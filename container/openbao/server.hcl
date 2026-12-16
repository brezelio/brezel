disable_mlock = true
api_addr = "http://openbao:8200"
max_lease_ttl = "8760h"
storage "file" {
  path = "/openbao/file/data"
}
listener "tcp" {
  address = "0.0.0.0:8200"
  tls_disable = true
}
