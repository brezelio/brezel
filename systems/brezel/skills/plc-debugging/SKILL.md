---
name: plc-debugging
description: Diagnose misbehaving PLC programs and machines by conversation, e.g. a timer that never finishes, an output that flickers or will not switch, a stuck SFC step or state machine, wrong analog values, lost retain data after download, watchdog/cycle-time faults, Modbus or OPC UA values that are off by one or byte-swapped, intermittent faults. Guides evidence gathering (online values, watch/trace, diagnostic buffer), maps symptoms to known PLC failure patterns, and proposes minimal, safe fixes. Use whenever the user reports that PLC logic, a sequence, a device or PLC communication does not behave as expected, on any platform (Siemens, Schneider, CODESYS, TwinCAT, Rockwell, ABB).
---
<!-- Based on SmailG/plc-programming/skills/debug/SKILL.md (commit 163dab0fddd3f970c388c666eccb2929883e4705), licensed under MIT. Copyright (c) 2026 SmailG. Modified by Kiwis & Brownies for Brezel, 2026-11: replaced the bundled validator script and its rule IDs with manual checks, mapped cross-references to the plc-* skill keys, removed plugin specifics, added a note on approval and qualified review for safety-related changes. -->

# Debugging PLC programs

**Safety first.** The user may be looking at a live machine.

- **Never** tell them to force outputs, bypass interlocks or download to a running process
  without first stating the consequence and asking whether it is safe (people, product,
  equipment). Nothing goes onto the controller without the user's explicit approval.
- Prefer observation (monitoring, trace) over intervention (forcing, online change).
- If the fault touches a safety function (E-stop, guard, safety PLC), the fix belongs in
  the safety program and must be reviewed and validated by a qualified person (in the
  EU under the Machinery Directive 2006/42/EC, from 2027-01-20 the Machinery Regulation
  (EU) 2023/1230). Do not propose workarounds in standard code.

## Method

1. **Pin down the symptom.** Get the expected behaviour and the actual behaviour, when it
   happens (always, intermittently, after a download, after a power cycle, in one mode
   only), what changed recently, and on which platform and firmware.
2. **Collect evidence before theorising.** Ask for the relevant code, which is the POU
   that writes the misbehaving signal, not just the one that reads it. Also ask for
   online values at the moment of failure: a watch table, trace or logic-analyzer
   capture, the diagnostic buffer or alarm log, the task cycle time, and any forces
   that are active.
3. **Find every writer.** Search the whole project for assignments to the signal: coils,
   `:=`, S/R, block outputs, HMI and OPC UA writes, forces. Several writers is the
   first suspect. In shared code, also look for an FB instance called at more than one
   place, and in Logix for one tag driven by OTE on several rungs.
4. **Match against known patterns.** Check `references/failure-patterns.md` (read it
   with read_skill), which is ordered by how often each pattern turns out to be the
   cause. Scan any code the user shares for the patterns that are visible in the text:
   timer, edge or counter calls inside `IF`/`CASE`/loops or skipped subroutines, double
   coils or OTEs, `=` used where `:=` was meant, and `=`/`<>` on REAL. With the shell
   tools you may parse an XML export in the Python sandbox to list every writer and
   every call site of an instance.
5. **Form one hypothesis at a time, and ask for the observation that separates it from
   the others.** Before accepting any check, ask what it would show if the hypothesis
   were false. If both answers look the same, the check proves nothing. For example,
   "the timer's ET stays at 0 while IN is TRUE" separates *not called* from *preset
   too long*.
6. **Fix minimally**, following the rules of the skill `plc-development` (read it with
   read_skill). State the deployment impact (online change or full download, instance
   re-initialisation, retain loss) and how to verify the fix: the exact values to watch
   and the expected result.
7. **Close the loop.** Ask for the result, and do not declare the problem fixed until
   the user reports it.

## Platform tools to ask for

| Platform | Evidence |
|---|---|
| Siemens TIA | watch/force tables, S7-1500 trace, **diagnostic buffer**, **call environment** for monitoring multi-instances, `GetError`/`GetErrorID`, OB80/OB121 entries, PLCSIM |
| Schneider Machine Expert (M2xx) | watch lists, trace, breakpoints (these stop only the debug task, and its I/O is not updated), `PLC_R.i_wLastApplicationError` / `i_wLastStopCause` / `i_lwSystemFault_1`, the device **Log** tab (`/usr/Syslog`), the web server's Diagnostics menu, simulation (no watchdogs, paid licence) |
| Schneider Control Expert (M340/M580) | animation tables, watch points, breakpoints, the diagnostic viewer, `%S`/`%SW` (`%S19` overrun, `%S15`/`%S18`/`%S20` error flags, `%SW125` last error, `%SW30`–`%SW47` task times) |
| CODESYS / TwinCAT | watch lists, trace/Scope, breakpoints and flow control, the device log, exception call stack |
| Rockwell | trend, cross-reference, controller fault log (major/minor faults), `GSV` fault info |

For details read the platform skills `plc-siemens`, `plc-schneider` and
`plc-other-platforms` with read_skill.
