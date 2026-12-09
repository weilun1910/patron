---
kind: repo
title: scopehound
url: null
trust: verified
meta: { "languages": { "Python": 92, "Shell": 8 }, "studentCommits": 118, "totalCommits": 121, "commitShare": 0.98, "stars": 9, "liveUsers": 9 }
---
# scopehound

Grabs every capture off the lab's oscilloscopes and spectrum analyzer, files it with who/what/when, and tells you when something drifted.

I wrote this because the Grasp Lab had four scopes, three shared USB sticks and a Google Drive folder with 2,300 files called things like `final_FINAL_ch2.csv`. Nobody could find last month's noise measurement, so we kept redoing them.

Nine people in the lab use it now. As of 1 Dec 2026 it holds 14,212 captures going back to February.

## What it does

- Talks to the instruments over the lab network with SCPI (pyvisa + pyvisa-py, no vendor drivers). Supported: Rigol DS1054Z, Siglent SDS2104X Plus, Keysight DSOX1204G, Siglent SSA3021X.
- `hound grab --tag "rev C unit 7, shorted inputs"` pulls every enabled channel, the timebase, the trigger settings and a screenshot, then writes one Parquet file plus a small JSON sidecar.
- Each capture is indexed in a SQLite file on the lab NAS: instrument, user, tags, git hash of whatever sled code was running (read from the sled's serial banner), timestamp.
- `hound find "noise floor" --since 2026-09-01` searches tags and notes.
- `hound watch` re-runs a saved check every night against new captures and posts in the lab Slack channel when a number moves more than a threshold. Example: the 60 Hz peak on the bench supply rail went from -71 dBV to -52 dBV on 14 Oct; it turned out to be a new soldering station on the same outlet strip.
- `hound compare A B` overlays two captures with their settings side by side and refuses to compare if the vertical scale or sample rate differ (this was the source of two wrong conclusions before scopehound existed).

## Install

```
pipx install ./scopehound
hound init --nas /Volumes/grasp-lab/hound   # once per lab
hound scopes                                # lists what it can see on the network
```

Needs Python 3.11+. Tested on macOS 14-15 and the lab's Ubuntu 22.04 box.

## Design notes

- Parquet over CSV: a 10 Mpt 4-channel capture is 160 MB as CSV and 31 MB as Parquet, and loads in 0.4 s instead of 11 s in pandas.
- SQLite over anything fancier. Nine users, one writer at a time, a NAS that sometimes disappears. WAL mode plus a retry loop handles it.
- Captures are never edited. A correction is a new capture that points at the old one.
- The nightly checks are plain Python functions in `checks/` with a decorator. Lab members have written 11 of the 17 checks themselves, which was the point.

## Numbers

- 14,212 captures, 412 GB, Feb-Dec 2026.
- Median time to find an old measurement, from an informal before/after poll of 7 lab members: "gave up or remade it" before, under a minute after.
- 3 real problems caught by `hound watch` before they cost a study session (the soldering station hum, a cracked electrode lead that showed up as a rising noise floor, and a scope whose probe compensation had been bumped).

## Changelog

- **2026-11-03** `compare` refuses mismatched settings. Spectrum analyzer support.
- **2026-09-12** Nightly checks and Slack posts.
- **2026-06-01** Search, tags, git hash capture.
- **2026-02-20** First version: grab and file from the Rigol only.

## Known issues

- The Keysight sometimes returns a truncated waveform over LAN when its memory depth is at max. Workaround: drop to 1 Mpt.
- No auth. Anyone on the lab network can write. Fine for us, not for anyone else.
- Screenshot capture on the Siglent takes 6 s and blocks everything else.
- Tests cover the parsing and indexing, not the instrument I/O (I mock the scopes, which means an update to a scope's own software can break it silently).
