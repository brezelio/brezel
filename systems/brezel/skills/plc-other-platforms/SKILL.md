---
name: plc-other-platforms
description: Platform knowledge for Beckhoff TwinCAT 3 (.TcPOU/.TcDUT/.TcGVL/.TcIO XML with CDATA, pragmas/attributes, FB_init, __NEW, PLC++), CODESYS V3.5 (SP22, PLCopenXML and .export, File-Based Storage, Static Analysis SA/NC rules, scriptengine), ABB Freelance (DCS - .prt block export, whole-project Unicode .csv, .plc/.ple, Bulk Data Manager) plus ABB Automation Builder (AC500) and 800xA Control Builder M, and Rockwell Studio 5000 Logix Designer (L5X/L5K, RLL neutral text XIC/XIO/OTE/TON, v36 IEC mnemonic renames, AOIs, FBD_TIMER in ST). Also reading a CODESYS/Machine Expert binary .project without the IDE (ST text, object inventory, build identity, comparing two versions, where a name is used). Use when working with any of these tools or files. For Siemens and Schneider use the skills plc-siemens and plc-schneider.
---
<!-- Based on SmailG/plc-programming/skills/other-platforms/SKILL.md (commit 163dab0fddd3f970c388c666eccb2929883e4705), licensed under MIT. Copyright (c) 2026 SmailG. Modified by Kiwis & Brownies for Brezel, 2026-11: the CODESYS project reader script and the plugin validator are not shipped; replaced them with procedures and manual structural checks, added a note on functional safety and downloads. -->

# Other platforms: Beckhoff, CODESYS, ABB, Rockwell

Load the reference for the platform in play. Each one lists the file format, the dialect's
differences from IEC 61131-3, and the traps.

| Platform | Current as of 2026-09 | Text/XML an assistant can safely write | Reference |
|---|---|---|---|
| Beckhoff TwinCAT 3 | 3.1 Build 4026; PLC++ announced (plain-text files, "almost fully compliant" with 61131-3 Ed.4), GA unverified | `.TcPOU` / `.TcDUT` / `.TcGVL` / `.TcIO` with **ST** bodies only | [references/beckhoff-twincat.md](references/beckhoff-twincat.md) |
| CODESYS V3.5 | SP22 (Patch 2); SP23 planned Q1 2027 | PLCopenXML (`tc6_0200`), `.export` (native), File-Based Storage `*.st` (preview) | [references/codesys.md](references/codesys.md) |
| CODESYS / Machine Expert `.project` (binary, no IDE) | undocumented format, reverse-engineered | **read only**: ST text and inventory by script; graphical wiring is a lead, not a fact | [references/codesys-project-files.md](references/codesys-project-files.md) |
| ABB Freelance (DCS) | Freelance 2024 (announced 2024-10-02); manuals read: 2019 | read the `.csv` export; bulk-edit via BDM Excel; **never hand-edit `.prt`/`.csv` for re-import without a backup** | [references/abb.md](references/abb.md) |
| ABB AC500 (Automation Builder) | CODESYS-based | PLCopenXML, `.export` (same-version only) | [references/abb.md](references/abb.md) |
| Rockwell Studio 5000 | v38 (Sept 2025) | L5X component exports, RLL neutral text, L5K | [references/rockwell-logix.md](references/rockwell-logix.md) |

## Cross-platform rules

- **Never hand-generate a graphical object archive.** That covers TwinCAT
  `<NWL>`/`<SFC>`/`<CFC>` `XmlArchive` implementations and CODESYS CFC XML. Write ST, or
  go through PLCopenXML import.
- **Version-pin every exchange file:**
  - The TwinCAT `ProductVersion` is optional, but keep it when editing.
  - Automation Builder `.export` imports only into the same version.
  - An L5X names its `SoftwareRevision`.
- **Qualify names the way the target expects:**
  - TwinCAT/CODESYS GVLs and enums with `{attribute 'qualified_only'}` need `GVL.x` and
    `E_X.Member`.
  - Logix has no qualifier: tags are controller- or program-scoped.

## Reading a CODESYS `.project` without the IDE

A repository that commits only the binary `.project` (CODESYS 3.5, Machine Expert) is not
opaque. The format is **undocumented**; the layout in the reference is reverse-engineered and
was checked on Machine Expert V2.x files only. No reader script ships with this skill: with
the shell tools you can write a short one in your Python sandbox (the file is a zip).

- From the layout you can: inventory the objects (`list`); print a POU's declaration and
  implementation (`st`); dump every ST POU and GVL/DUT declaration (`dump-st`); list the
  element records of an LD/FBD POU (`graph`); read each application's CodeId / DataId and
  the last save time (`info`, a lead to which saved project a PLC runs; the IDE decides);
  compare two versions (`diff`); find every use of a name (`xref`, heuristic, by name only).
- **Prefer a PLCopen XML export from the IDE when one can be had.** Use your reader for ST
  text, inventories and as a lead, and **verify graphical wiring in the IDE** before acting
  on a decoded graph: wiring is not decoded.
- Treat the `.project` as untrusted input and never write back into it.
- Details, what is decoded and what is a heuristic:
  [references/codesys-project-files.md](references/codesys-project-files.md).

## Check before handing over

No validator ships with this skill. Check the structure yourself; with the shell tools you
can parse XML/CSV exports in your Python sandbox. Never claim that a validator ran, and tell
the user to build in the IDE and fix what it reports.

- **TwinCAT:** root `<TcPlcObject>` with a `Version`; every object has a `Name` and an `Id`
  that is a unique `{GUID}`; every POU/DUT/GVL has a `<Declaration>`; a DUT declaration
  starts with `TYPE`, a GVL contains `VAR_GLOBAL`; the name in the declaration equals the
  `Name` attribute and the file name.
- **Logix (L5X / neutral text):** root `<RSLogix5000Content>` with `SchemaRevision`,
  `SoftwareRevision` and `TargetType` (and a `<Controller>` when the target type is
  Controller); no routine or tag defined twice in one scope; every
  rung ends with `;`, brackets and parentheses balance, `,` only inside a branch `[ … ]`;
  each instruction has its operand count (both the v36 IEC names and the older mnemonics);
  no OTE written on the same operand in several rungs; ST blocks closed.
- **CSV lists (ABB Freelance):** the file decodes (Unicode); no duplicate column names or
  duplicate names in data rows; differing row widths are normal for multi-record exports and
  a defect only in a single table.

For a new TwinCAT POU, start from [assets/FB_Template.TcPOU](assets/FB_Template.TcPOU)
together with [assets/E_TemplateState.TcDUT](assets/E_TemplateState.TcDUT). Give every
object a fresh GUID.

## Safety and commissioning

Under the Machinery Directive / Machinery Regulation (EU) 2023/1230, safety functions must
be designed, reviewed and validated by a qualified person. Generated code is a draft for that
review. Never download, do an online change or write values on a running machine without the
user's explicit approval.
