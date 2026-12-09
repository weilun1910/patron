---
kind: repo
title: forearm-sled
url: null
trust: verified
meta: { "languages": { "C": 58, "Python": 24, "KiCad": 14, "Shell": 4 }, "studentCommits": 341, "totalCommits": 374, "commitShare": 0.91, "stars": 23, "contributors": 3 }
---
# forearm-sled

A strap-on muscle-sensing sled for the Grasp Lab's tendon-glove study. Eight surface EMG channels, a 24-bit front end, an nRF52840 and a 300 mAh LiPo cell, in a package that now fits under a sweatband (41 x 28 x 9 mm on rev C).

The sled streams muscle activity to a laptop so the lab's grip classifier can open and close a servo gripper while a volunteer wears it. Rev A was a dev kit with jumper wires taped to an arm. Rev C is what eleven volunteers wore for the fall 2026 sessions.

I designed all three PCB revisions, wrote the C code on the nRF52840, and wrote the host-side Python that receives packets. Priya R. (grad student, Grasp Lab) owns the grip classifier. Dmitri K. machined the strap clip. Commit share is mine except for the classifier folder and the clip CAD.

## What's in here

```
pcb/            KiCad 8 projects for rev A, B, C (+ gerbers, BOM, pick-and-place files)
mcu/            C for the nRF52840 (nRF Connect SDK 2.6, Zephyr)
host/           Python receiver, live plot, CSV/Parquet writer
classifier/     Priya's grip model (not mine, vendored here for convenience)
notes/          rev notes, current budget spreadsheet, test logs
```

## Getting it running

1. Flash `mcu/` with `west build -b nrf52840dk_nrf52840 && west flash` (or the Rev C target `forearm_sled_c`).
2. `pip install -r host/requirements.txt` then `python host/receive.py --port auto`.
3. Put the electrodes on clean skin. Ground electrode on the bony bit of the elbow. Wait 30 s for the high-pass filter to settle before trusting anything.

## How it works

- **Front end.** ADS1299 sampling 8 channels at 1 kHz, 24-bit. Right-leg-drive loop on rev B onward, which is what killed most of the 60 Hz hum. Input-referred noise floor went from 12 uV RMS on rev A to 2.9 uV RMS on rev C (bench, shorted inputs, 10 s windows, `notes/noise-runs.md`).
- **Getting it small.** Rev A was 78 x 52 mm on two copper layers. Rev C is 41 x 28 mm on six layers with a solid ground plane under the analog section, 0402 passives, and the antenna keep-out moved to the short edge. The analog and digital grounds meet at one point next to the ADC.
- **Current budget.** Rev A drew 21 mA average and died in about 14 hours. Rev C averages 2.6 mA while streaming and 38 uA idle, so one charge covers a full five-day study week. How I got there is in the separate write-up (`notes/sleep-current-report.pdf`).
- **The link.** BLE 5, 2M PHY, 247-byte packets, 8 channels x 24 bits batched 10 samples per packet. On rev B the link dropped 6% of packets past 4 m through a body. I retuned the pi matching network with the lab's VNA (it was 40 MHz off) and went to a connection interval of 7.5 ms. Packet loss on rev C is 0.3% at 6 m, worn on the forearm, laptop behind the volunteer.
- **MCU code.** The ADS1299's data-ready line triggers an interrupt that kicks a SPI DMA transfer, so the CPU sleeps between samples. A ring buffer holds 200 ms in case the radio stalls. Timestamps come from the RTC so the host can line samples up with the gripper's commands.

## Results so far

- 11 volunteers, 34 sessions, 61 hours of recordings, Oct-Nov 2026.
- Priya's classifier hit 91% grip-state accuracy on held-out volunteers with rev C, up from 78% on rev B, mostly because of the lower noise floor and fewer dropped packets (her numbers, `classifier/README.md`).
- First power-on of all 12 rev C units: 10 worked out of the box, 2 had a reversed TVS diode (my footprint error, fixed in the rev C.1 files).

## Changelog

- **2026-11-20** rev C.1 files: corrected TVS footprint, added test pads for the 1.8 V rail.
- **2026-10-02** rev C: six layers, 41 x 28 mm, new antenna match, 38 uA idle.
- **2026-07-15** rev B: right-leg drive, 4 layers, first strap version.
- **2026-04-10** rev A: two-layer proof that the ADS1299 + nRF combo works at all.

## Known issues

- Motion artifacts are still bad when the strap is loose. A dry-electrode version is on the list, not started.
- Charging over the pogo pins is slow (2.5 h). I picked a conservative charge current and never revisited it.
- The host receiver is single-threaded and the live plot stutters above 4 sleds at once.
- No enclosure gasket. Do not let volunteers sweat into it for an hour (ask me how I know).
