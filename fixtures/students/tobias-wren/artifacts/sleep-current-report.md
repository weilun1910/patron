---
kind: document
title: Getting the forearm sled from 21 mA to 38 uA
url: null
trust: document
meta: { "type": "lab report", "lab": "Grasp Lab", "date": "2026-09-18", "pages": 6 }
---
Getting the forearm sled from 21 mA to 38 uA
Tobias Wren, Grasp Lab internal report, 18 September 2026

1. Why this mattered

The fall study needs each volunteer to wear the sled for five days, about three hours of streaming a day, with no charging at home (volunteers forget, and a dead sled loses a session). Rev A averaged 21 mA and lasted about 14 hours on a 300 mAh cell. The target was 15 hours of streaming plus five days of standby on one charge, which works out to under 3.5 mA streaming and under 60 uA idle.

2. How I found where the current went

I put a 1 ohm shunt in series with the cell and logged it with the lab's Joulescope at 1 MHz for 60 s windows in each operating mode, then broke the trace down by what the chip was doing at each moment (radio events line up with spikes every connection interval, ADC reads line up with the data-ready interrupt). Every number below is the mean of three 60 s windows on the same unit, rev B unless noted.

| Mode | Rev A | After fixes (rev C) |
|---|---|---|
| Streaming, 8 ch at 1 kHz | 21.0 mA | 2.6 mA |
| Idle, radio advertising | 4.8 mA | 0.21 mA |
| Idle, radio off (deep sleep) | 2.1 mA | 38 uA |

3. What was eating it, biggest first

a) The CPU never slept. The rev A code polled the ADS1299 data-ready pin in a loop. Moving to an interrupt plus a SPI DMA transfer, and letting Zephyr's idle thread drop into System ON sleep between samples, cut streaming current from 21.0 to 9.4 mA on its own.

b) The radio was talking too often with tiny packets. Rev A sent one sample set per packet at a 7.5 ms interval with 1M PHY. Batching 10 sample sets into 247-byte packets on 2M PHY dropped radio-on time by about 70%. Streaming went to 4.1 mA.

c) The analog front end was running when it didn't need to. The ADS1299 internal reference and right-leg drive draw about 1 mA together. In standby the code now powers them down and re-enables them 50 ms before streaming starts (they need that long to settle, which I measured as 38 ms worst case across 5 units).

d) A 3.3 V LDO with a 1.2 mA quiescent draw. Rev A used a cheap LDO because it was in the lab drawer. Rev C uses a buck converter for the digital rail (90% efficient at our load) and a 1.5 uA quiescent LDO only for the analog rail, where switching noise would hurt.

e) A pull-up I forgot about. A 10 kohm pull-up on an unused GPIO, held low by the MCU, was burning 330 uA in every mode. Found it only because the deep sleep number refused to go below 400 uA. Removed on rev C.

4. Result

Streaming 2.6 mA, deep sleep 38 uA. With three hours of streaming a day the 300 mAh cell lasts 5.8 days in practice (measured on two volunteers' units during the pilot week, 5.6 and 6.1 days). The study ran all of October without a single session lost to a flat cell.

5. What I would do differently

- Measure first. I spent two weeks on a smaller antenna before I knew the radio was only a third of the problem.
- The 50 ms settle time for the front end is conservative. With a per-unit settle check it could probably be 40 ms, but it is not worth the risk for this study.
- A fuel gauge chip would have saved me from estimating remaining charge from cell voltage, which is unreliable on LiPo between 3.7 and 3.9 V.

Appendix: raw Joulescope captures, the per-mode spreadsheet and the code diff for each fix are in forearm-sled/notes/current/.
