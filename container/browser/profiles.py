"""Local single-writer profile storage. Only the adapter has S3 credentials."""
import os
import shutil
import tarfile
import tempfile
from pathlib import Path

import boto3
from botocore.config import Config
from cryptography.hazmat.primitives.ciphers import Cipher, algorithms, modes

DIRECTORY = Path('/profiles/current')
LIMIT = 512 << 20
CHUNK = 1 << 20


def clean():
    if DIRECTORY.is_symlink():
        DIRECTORY.unlink()
    elif DIRECTORY.exists():
        shutil.rmtree(DIRECTORY)


class Profile:
    def __init__(self, identifier, archive=None):
        self.key = archive or f'browser-profiles/{identifier}.tar.gz.enc'
        self.bucket = os.environ['S3_BUCKET']
        self.s3 = boto3.client('s3', endpoint_url=os.environ['S3_ENDPOINT'], region_name='us-east-1',
                               config=Config(connect_timeout=3, read_timeout=20, retries={'max_attempts': 2}))
        self.aes = algorithms.AES(bytes.fromhex(os.environ['PROFILE_KEY']))

    def restore(self, required=False):
        clean()
        DIRECTORY.mkdir(mode=0o700)
        try:
            obj = self.s3.get_object(Bucket=self.bucket, Key=self.key)
        except self.s3.exceptions.NoSuchKey:
            if required:
                raise
            return
        with obj['Body'] as body, tempfile.TemporaryFile() as archive:
            remaining = obj['ContentLength'] - 28
            if not 0 < remaining <= LIMIT:
                raise ValueError('Invalid profile length')
            decryptor = Cipher(self.aes, modes.GCM(body.read(12))).decryptor()
            decryptor.authenticate_additional_data(self.key.encode())
            while remaining:
                chunk = body.read(min(CHUNK, remaining))
                if not chunk:
                    raise ValueError('Incomplete profile')
                archive.write(decryptor.update(chunk))
                remaining -= len(chunk)
            archive.write(decryptor.finalize_with_tag(body.read(16)))
            archive.seek(0)
            with tarfile.open(fileobj=archive, mode='r|gz') as tar:
                total = 0
                for entry in tar:
                    total += entry.size
                    if total > LIMIT or not (entry.isfile() or entry.isdir()):
                        raise ValueError('Invalid profile entry')
                    tar.extract(entry, DIRECTORY, filter='data')

    def save(self):
        if DIRECTORY.is_symlink() or not DIRECTORY.is_dir():
            raise ValueError('Missing profile directory')
        total = 0

        def regular(entry):
            nonlocal total
            if not (entry.isfile() or entry.isdir()):
                return None
            total += entry.size
            if total > LIMIT:
                raise ValueError('Profile too large')
            return entry

        with tempfile.TemporaryFile() as archive, tempfile.TemporaryFile() as encrypted:
            with tarfile.open(fileobj=archive, mode='w:gz', compresslevel=1) as tar:
                tar.add(DIRECTORY, arcname='.', filter=regular)
            if not total or archive.tell() > LIMIT:
                raise ValueError('Invalid archive size')
            archive.seek(0)
            nonce = os.urandom(12)
            encrypted.write(nonce)
            encryptor = Cipher(self.aes, modes.GCM(nonce)).encryptor()
            encryptor.authenticate_additional_data(self.key.encode())
            while chunk := archive.read(CHUNK):
                encrypted.write(encryptor.update(chunk))
            encrypted.write(encryptor.finalize())
            encrypted.write(encryptor.tag)
            encrypted.seek(0)
            # The local adapter owns the only slot. One PUT replaces the object atomically.
            self.s3.put_object(Bucket=self.bucket, Key=self.key, Body=encrypted)
