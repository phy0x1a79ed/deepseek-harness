# Agent Note: Headless settings-document reveal

Status: implemented

English | [中文](2026-08-25-headless-settings-document-reveal.zh.md)

## Problem

The Settings header offers *Open configuration file*, and on a host with no reachable desktop the gesture produced one fixed refusal with no path, no reason, and nothing to act on. Two independent defects met there. `canOpenNativePath` reported a desktop opener on any WSL kernel, including a harness started outside an interactive shell, whose minimal `PATH` cannot resolve the Windows launcher the open actually spawns. And `settings.openDocument` never asked whether the host could open a path at all, so even an honest capability answer had nowhere to go: its response value was `{ opened: true }` and nothing else. The parallel `agentPreset.openDocument` had solved the same problem, which made the asymmetry the tell.

## Decision

`canOpenNativePath` answers for WSL by whether the Windows launcher resolves, not by the kernel release alone. A display server still settles the question first, so a WSL host running a Linux GUI is unaffected. `WSL_LAUNCHER` names the executable once, and `openWslPath` spawns that same name — the capability answer is honest only while it probes for the program the open runs. Interop can still refuse at spawn time, so a caller keeps handling an open that fails despite a true answer.

`settings.openDocument` answers `{ opened: false, path }` where the host reaches no desktop, matching `agentPreset.openDocument`. `prepareDocument()` runs first either way, so the revealed path always names a file that exists. The existing absent-provider, no-document, and cancellation refusals keep their codes: not opening is a success carrying the location, not an error. The apiproxy `nativeOpen` config field already overrides the capability decision, so a deployment whose platform detection would mislead needs no new option.

The Settings action records that path and renders it beside the button as Host text — never a link, because this browser may be nowhere near that filesystem. A genuine open failure keeps its localized refusal. A stale path never outlives its answer: the next gesture clears it, since a deployment can gain an opener between clicks.

## Verification

Unit tests cover the predicate on macOS, Windows, desktop Linux with and without a display server, an unsupported platform, and WSL from each of its three markers — asserting that the probe names the executable `openWslPath` spawns, and walking a real `PATH` for the present, non-executable, and absent cases. Apiproxy tests pin the revealed-path answer and that preparation still ran. Store and component tests cover the reveal, the absence of an alert, and the clearing gesture. The `settings-chrome` Web lane pins `nativeOpen: false` in an overlay so the branch renders identically on a developer desktop and headless CI, and drives the real gesture through to the rendered path.

## Alternatives considered

**Pin `nativeOpen: false` on the affected deployment and leave the predicate alone.** Rejected as the only fix: it is correct for one host while the predicate keeps promising a desktop on every WSL host started outside an interactive shell, so tool-row file opens and preset rows stay wrong there and each new deployment repeats the configuration. The field remains the right override where detection cannot know better, such as containers and test lanes.

**Report the Host's spawn error instead of a fixed string.** Rejected as the answer: `spawn powershell.exe ENOENT` names the mechanism, not the thing the reader wants, which is where the file is. The localized refusal stays for failures that are genuinely failures.

**Probe interop by running the launcher.** Rejected because the capability is consulted per request and a synchronous answer cannot spawn a process. A `PATH` hit is the closest honest answer available, and the note above records what it still cannot promise.

**Treat a missing launcher as a reason to open through `xdg-open` instead.** Rejected because it contradicts the WSL decision this repository already made: the operator's desktop and browser live on Windows, and a Linux desktop association on a WSL host is optional and usually absent.

## Consequences

A deployment that reaches no desktop shows where its configuration lives instead of refusing, which is the only useful answer for a browser on another machine. Every surface asking the capability — tool-row file opens, preset rows, the produced-files folder action — stops offering a control that cannot work on a WSL host without interop. A WSL host that does have interop behaves exactly as before. The `settings.openDocument` response value is now a union, so a consumer must narrow it before assuming an open happened.
