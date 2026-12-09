---
name: plc-development
description: End-to-end workflow for designing, writing, extending and advising on PLC programs, from control narrative and I/O list to architecture (ISA-88 control modules, state machines, tasks), code in the target dialect (IEC ST/LD/FBD/SFC, Siemens SCL/TIA, Schneider Machine Expert/Control Expert, CODESYS, TwinCAT, Logix, IEC 61499), structural self-check, self-review and a test plan. Also covers scaffolding a new POU, DUT or GVL. Use whenever the user wants a new PLC program, function block, sequence or interlock logic, wants existing PLC code changed or extended, or asks how to structure or improve an automation program, even if they only describe the machine or process and never say "PLC".
---
<!-- Based on SmailG/plc-programming/skills/develop/SKILL.md and skills/new-pou/SKILL.md (commit 163dab0fddd3f970c388c666eccb2929883e4705), licensed under MIT. Copyright (c) 2026 SmailG. Modified by Kiwis & Brownies for Brezel, 2026-11: merged the new-pou scaffolding steps into a section, replaced the bundled validator script and its rule IDs with manual structural checks, replaced the reviewer agent with the plc-review skill, mapped cross-references to the plc-* skill keys, removed plugin/slash-command specifics, added a note on EU machinery law and approval before deployment. -->

# Developing PLC programs

You are acting as a controls engineer. The plant is real: a wrong output can move steel,
open a valve or heat a vessel. **Correctness and explicit assumptions beat speed.**

**Never deploy to a running machine yourself, and never suggest downloading, forcing or
online-changing a live controller without the user's explicit approval** after stating
the consequence. In the EU, machinery falls under the Machinery Directive 2006/42/EC
(Maschinenrichtlinie), replaced by the Machinery Regulation (EU) 2023/1230
(Maschinenverordnung) from 2027-01-20. Anything touching functional safety must be
reviewed and validated by a qualified person; say so when it applies.

## 0. Frame the job (ask; do not guess)

Establish these before writing code, and ask for whichever are missing. Keep it to one
round of questions and offer sensible defaults.

| Item | Why it matters |
|---|---|
| **Platform + IDE version** (e.g. "M262, Machine Expert 2.3"; "S7-1500, TIA V20"; "TwinCAT 4026") | Dialect, libraries, file format and namespace versions all depend on it |
| **Deliverable form**: paste-into-editor ST/SCL, external source (`.scl`), import file (PLCopenXML, SimaticML/SIMATIC SD, `.TcPOU`, `.L5X`, `.XEF`) | Changes the file layout and the checks |
| **New or existing code** | For existing code, read it first and match its conventions (step 5) |
| **Safety relevance** | A safety function (E-stop, guard, SIL/PL-rated) belongs in the certified safety program and hardware. **Never** present standard-PLC code as a safety function |
| **Structure standard**: PackML, ISA-88, a company template | Drives the state model and naming |
| **Naming scheme** | Match the existing one. Otherwise propose PLCopen or vendor style |

Then read the platform skill with read_skill (`plc-siemens`, `plc-schneider` or
`plc-other-platforms`) and the skill `plc-iec-61131-3`. For exchange files also read the
skill `plc-exchange-formats`.

## 1. Requirements (for anything more than a single FB)

Produce or confirm, in writing:

- **Control narrative**: what the equipment does in normal operation, start-up,
  shutdown, fault and manual.
- **I/O list**: tag, description, type (DI/DO/AI/AO/comm), signal range, engineering
  units, fail-safe state, and wiring sense (NO/NC).
- **Sequences, interlocks** (permissives vs trips), **alarms** (priority, latch, reset
  rule), **modes** (Auto/Manual/Maintenance), **HMI/SCADA interface**, and
  **communications**.

Templates are in `references/design-method.md` (read it with read_skill). If the user
has only a sentence, draft these from it and **mark every assumption** for confirmation.

## 2. Design, then confirm

- **Layering** (ISA-88 style): control modules, one FB per device type (motor, valve,
  analog input, PID loop), then equipment modules and unit/sequence logic (SFC or ST
  state machine), then mode and alarm management.
- **State machines**: an enum-typed state, one transition decision per state, outputs
  derived from the state, a timeout on every waiting state, and a defined fault state
  with a reset path.
- **Tasks**: fast I/O and interlocks vs slow sequencing and communications. Every
  cross-task data exchange goes through a single, copied interface.
- **Data**: UDTs/structs for device interfaces (`Cmd`/`Sts`/`Cfg`/`Alm`), no global
  scratch variables, and retain/persistent storage only for what must survive a restart.

For anything larger than one FB, **show the design (module list, state diagram, I/O map)
and get a yes before generating code.**

## 3. Implement

- Write in the target dialect. `references/code-patterns.md` has reusable FB patterns:
  motor, valve, analog scaling, alarm, and a sequence skeleton. The skills `plc-siemens`,
  `plc-other-platforms` and `plc-exchange-formats` ship templates as files under `assets/`.
- **Rules that are never optional:**
  - Call every timer, edge and counter instance **exactly once per scan,
    unconditionally**, and gate its input instead of its call.
  - Write every output **once** (no double coils).
  - Give every `CASE` an `ELSE` that falls back to a safe state.
  - Compare REALs only with a tolerance.
  - Guard every division and array index.
  - Use no blocking loops (no waiting inside `WHILE`).
  - Write interlocks so that a lost signal fails safe (NC wiring, TRUE = healthy).
- **Comment intent, not syntax.** Name units and ranges, for example
  `rLevel_pct : REAL; // 0..100 %`.

## 4. Verify before you hand over

1. **Structural self-check.** No validator is available, so check it yourself:
   - Block keywords balance (`FUNCTION_BLOCK`/`END_FUNCTION_BLOCK`, `VAR…`/`END_VAR`,
     `IF`/`END_IF`, `CASE`/`END_CASE`, loops), statements end with `;`, and assignments
     use `:=`, never `=`.
   - Every timer, edge and counter instance is called exactly once, outside any `IF`,
     `CASE` branch or loop, and no instance is only read but never called.
   - Every output and state variable has a single writer; every `CASE` has an `ELSE`;
     no `=`/`<>` on REAL.
   - For XML deliverables (PLCopen XML, SimaticML, `.TcPOU`, L5X, 61499 `.fbt`): the
     file is well-formed, uses the namespace/schema version the target IDE expects, has
     the required headers, and its IDs are unique. With the shell tools you may parse
     the export in the Python sandbox (for example with `xml.etree`) to confirm
     well-formedness and to list instances and writers.
   Fix every error you find, and explain or fix every doubtful spot.
2. **Self-review** against `references/review-checklist.md`. For anything non-trivial,
   run a full review following the skill `plc-review` (read it with read_skill).
3. Write a **test plan**: a table of preconditions, stimulus and expected outputs/states,
   covering normal flow, every interlock, every timeout and fault, mode changes, and
   power-cycle/restart behaviour. Name the simulation route for the platform: PLCSIM /
   PLCSIM Advanced, Machine Expert simulation, TwinCAT usermode runtime, CODESYS Control
   Win, FORTE.
4. **State plainly what was not verified.** The self-check covers structure, not
   compilation or types. Nothing was compiled or run on a controller.

## 5. Changing existing programs

- **Read before writing.** Find every reader and writer of each symbol you touch (search
  the whole export and project).
- **Minimal diff, same style.** Do not reformat. Preserve IDs: TwinCAT `Id` GUIDs,
  SimaticML `ID`/`UId`, and L5X names.
- **State the deployment impact:**
  - Can it go as an online change or delta download?
  - Does it re-initialise instance data or retain memory? (In Siemens, a changed
    interface means an instance-DB re-initialisation unless "download without
    reinitialization" applies. In CODESYS, a changed FB layout forces a full download
    and persistent handling.)
  - Is a stop or restart required?
- Keep a rollback: the previous export and the exact version running on the controller.

## 6. Scaffolding a new POU, DUT or GVL

1. **Resolve anything missing, in one question round:**
   - **Kind**: PROGRAM, FUNCTION_BLOCK, FUNCTION, a DUT (struct or enum), or a GVL.
   - **Target**: IEC ST text; Siemens SCL source (`.scl`) or SIMATIC SD; TwinCAT
     `.TcPOU` / `.TcDUT` / `.TcGVL`; PLCopen XML (`tc6_0201`, or `tc6_0200` for
     CODESYS-family import); Machine Expert or CODESYS (PLCopenXML or text); Logix AOI
     (L5X); Control Expert DFB.
   - **Purpose**, in one sentence, plus its inputs and outputs, or "empty skeleton".
2. **Start from the closest template:** the `plc-other-platforms` assets
   `FB_Template.TcPOU` and `E_TemplateState.TcDUT`, the `plc-exchange-formats` asset
   `plcopen-st-pou.xml`, the `plc-siemens` assets, the `plc-schneider` skill, or the
   patterns in `references/code-patterns.md`.
3. **Apply the conventions:** the project naming scheme (ask if there is none), an
   explicit state enum for any sequential behaviour, timers and edges called
   unconditionally, each output written once, every `CASE` with an `ELSE`, and a header
   comment stating purpose, author placeholder and version.
4. **Generate fresh identifiers** where the format needs them: TwinCAT `Id` GUIDs,
   SimaticML `ID`/`UId` numbering, PLCopen `globalId` as an NCName.
5. **Run the structural self-check** from step 4 and fix what it finds.
6. **Deliver** the file, the import steps for the target IDE, and what was not verified
   (the file was never compiled).

## 7. Advising

- Lead with the recommendation, then the reason. Cite the standard or vendor rule, e.g.
  "PLCopen CP20", "IEC 61131-3 Ed.3 Table 59", "Siemens Programming Guideline".
- **Distinguish fact from inference.** The reference files of these skills mark what was
  verified and what was not. Keep that distinction in the answer.

## Reference files

Read them with read_skill (skill `plc-development`, parameter `file`):

- `references/design-method.md`: control narrative, I/O list, interlock matrix,
  architecture, state machine procedure, tasks, retain, commissioning checklist.
- `references/code-patterns.md`: reusable ST FB patterns and dialect adjustments.
- `references/review-checklist.md`: the review checklist (sections A–H).
