# Code 3 — web wallpaper for Wallpaper Engine

[![tests](https://github.com/wladbelsky/Code3/actions/workflows/tests.yml/badge.svg)](https://github.com/wladbelsky/Code3/actions/workflows/tests.yml)

An isometric small town and its public safety center: a fire station, a police station and EMS, with the hospital,
houses, a school and a park around them. Engines, ladders, ambulances, patrol cars and two helicopters roll out to
calls on their own, lights and sirens, while the town's traffic pulls over for them; a dispatch terminal (CAD) logs the
radio traffic. Quiet spells and busy nights come on their own (or with the music, if you choose), the light bars
flash to the beat, the time of day follows your PC clock and the town follows the seasons.
From the author of [Forward Air Base](https://github.com/wladbelsky/air-base-wallpaper) and
[Carrier Strike Group](https://github.com/wladbelsky/carrier-wallpaper).

![The town by day](screenshots/day.jpg)

- **Live demo** (runs in the browser): https://wladbelsky.github.io/Code3/

## Install

From source:

1. Copy the `Code 3` folder into
   `...\Steam\steamapps\common\wallpaper_engine\projects\myprojects\`,
   or in Wallpaper Engine choose **Open Wallpaper → Open from File** and pick `project.json`.
2. Audio reaction needs audio recording enabled in the WE settings (it is on by default).
3. The panel's collapse button needs mouse input enabled in WE. The mouse never moves the camera.

## Performance

Light on purpose: the town is a few hundred draw calls, the simulation a fraction of a millisecond a frame. It draws
with WebGPU (three.js r187) where the browser has it — Wallpaper Engine's does — and falls back to WebGL 2 otherwise. On
WebGPU the light bars, the fires and the street lamps really light what is around them (up to ~100 lights at once, on the
wet road too); on WebGL 2 they glow as before. `perfFlags({ glow: false })` (or `?glow=0`) turns those lights off — it is not
lighter: without them the fixed set of lights is shaded on every pixel (~2 ms more on an iGPU). Air 1's
searchlight is a beam of light in the air (**Volumetric light**, on by default; thicker in fog and rain), and at night the
lights glow softly (**Bloom**, on by default; it runs only towards night, the beam only while it is lit); shadows fade in rain and fog and towards dusk. To go
lighter still: lower the **FPS limit** in Wallpaper Engine's settings (30 is plenty), turn **Shadows**, **Volumetric
light** or **Bloom** off, lower
**Civilian traffic**. Wallpaper Engine pauses it under fullscreen apps by default.

To measure it on your machine: in Wallpaper Engine set Settings → General → **CEF devtools port** (e.g. 8080), open
`http://localhost:8080` in Chrome, pick the wallpaper and type `perfReport(60)` in its console — after a minute it logs
the backend (WebGPU / WebGL 2), the frame time (average, 95th percentile, worst, stutters), the CPU time per frame,
draw calls and triangles.
`perfFlags({ gputime: true })` and a reload (F5 in the devtools) add the GPU time; `perfFlags({})` turns it off again.

Measured on an Intel UHD 770 (integrated), Chrome, 1920x1080, a 99 Hz monitor, no FPS limit — the old three.js r149 / WebGL
build against this one (r187, WebGPU); a discrete GPU has plenty of headroom either way:

| | FPS | frame ms (95th %) | GPU ms | CPU ms | draw calls |
|---|---|---|---|---|---|
| r149, day | 91 | 10.9 (11.6) | 8.8 | 3.0 | 249 |
| r149, night | 78 | 12.8 (21.5) | 9.5 | 1.8 | 247 |
| **r187 WebGPU, day** | **93** | 10.7 (11.4) | **5.8** | 3.2 | 285 |
| **r187 WebGPU, night** (bloom, the lights lighting the street) | **84** | 12.0 (21.4) | **7.9** | 3.0 | 305 |
| r187 WebGPU, rainy night (wet roads) | 77 | 13.0 (21.8) | 9.1 | 3.0 | 302 |
| r187 WebGPU, night, Air 1's beam lit | 74 | 13.5 (21.7) | 9.2 | 3.3 | 292 |
| r187 WebGL 2 fallback, night | 52 | 19.4 (22.5) | 17.3 | 2.9 | 307 |

## The town

- **The public safety center** in the middle: a fire station with six drive-through bays and roll-up doors
  (Station 12), the quarters upstairs and a hose tower, the police station with its lot, and a helipad.
- Around it: the hospital with its ER and a helipad on the roof, a gas station and a strip mall, the high school and
  its field, apartments, a park with a pond, and three blocks of houses, each with its own address.
- Streets with crosswalks, traffic lights at the main crossings and all-way stops elsewhere; street lights at night.
- **Seasons** (property **Season**: by the PC date, or fixed): snow on the roofs and firs in winter, green in spring
  and summer, golden and red trees in autumn. **Snowfall / falling leaves** can be switched off.
- **Weather**: it changes now and then (or set it to clear, rain or fog). Rain greys the sky and brings the street lights on
  early, the roads go dark and shine with the street lights and the red and blue of the light bars, and there are more
  crashes. In winter it snows harder instead; fog comes in the mornings.
- **Thunderstorms** now and then on summer afternoons (or set **Weather** to Thunderstorm): the sky goes dark, the rain
  comes down harder and slants in the gusts, lightning lights up the whole town and a bolt comes down at the edge of the
  screen. The CAD gets a severe thunderstorm warning; Air 1 and Medevac 1 stay on the ground (the medics take the trapped
  to the ER themselves), there are more crashes and fire alarms, fewer people out — and now and then the lightning strikes
  a house and sets it on fire. In winter a storm is a blizzard: twice the snow, driven by the wind.

![A thunderstorm at dusk](screenshots/storm.jpg)
- **Town name** property: on the station, police, hospital and school signs and on the panel.
- **Pedestrians**: people walk from door to door — out of the houses and apartments to the
  school and the shops in the morning, home in the evening, round the park's gazebo in between; they cross on the green
  or when the street is clear, keep out of each other's way, and wait at the corners side by side; joggers run the
  sidewalks. Fewer at night, in the rain and in winter. In the rain most of them walk under umbrellas; in winter they
  wear jackets and knit hats. Cars stop for them on the crosswalks and at the driveways, and so do the units on their
  way home; a unit on a run doesn't stop — people hurry out of its way. Property **Pedestrians**
  sets how many by day (0 … 160, 60 by default; 0: none).

## Units

| Unit | Home | |
|---|---|---|
| Engine 12, Ladder 12, Rescue 12 | fire station bays | the ladder's aerial lies over the cab |
| Medic 12, Medic 14 | fire station bays | Type I ambulances |
| Battalion 1 | fire station bay | the chief's SUV |
| 2-Adam-11 … 15 | police lot | patrol cars |
| Air 1 | the helipad by the station | the police helicopter, a searchlight under the nose |
| Medevac 1 | the hospital's roof pad | the air ambulance |

- Units roll out with lights flashing (on the beat while music plays), keep right, slow down through red lights and
  stop signs, and pull over at the curb on scene; on the way back they stop at red lights.
- The fire station has drive-through bays: out through the front doors onto Main St, back in from the yard behind,
  up the lane beside the station; patrol cars back out of their stalls and pull in nose first.

- **Traffic**: cars pass through town by the lights and the stop signs. When a unit comes up with lights and siren they
  pull over to the curb and stop, and the unit passes on the centre line; otherwise they give way to units turning across,
  and back off a little if one has to get by. Property **Civilian traffic** sets how many by day (fewer at night, more
  on a busy night).
- **Routine traffic**: the school bus in the morning and after school (red lights on at its stops, the traffic waits),
  the garbage truck going house to house in the morning, a delivery van pulled over with its hazards on.
- **Neighbouring districts**: a county engine and rescue in lime, a private ambulance service, the sheriff's SUVs pass
  through town with lights and sirens now and then — a steady stream when the town is busy. They are not on the CAD.
  Property **Units from other districts passing through**.

![An engine passing traffic pulled over on Main St](screenshots/traffic.jpg)

![A winter night run](screenshots/run.jpg)

![Rain at night](screenshots/rain.jpg)

- **Quiet hours at the station**: when the town is calm a unit rolls out onto the apron now and then — the engine tests
  its pump, the ladder raises its aerial, the ambulances get washed — and backs in again. At night every car and unit
  lights the road ahead.

## Dispatch

Calls come in on their own: medical calls and falls, fire alarms, structure fires, crashes, vehicle fires, gas odors,
traffic stops, suspicious vehicles, burglary alarms, disturbances, mutual aid out of town. The dispatcher sends the
free units each call needs (a structure fire gets the engine, the ladder, the rescue, a medic, the chief and a patrol
car); what is missing joins as units come free. The **dispatch terminal** (CAD) shows the active calls with their
units' status and the radio traffic: the dispatcher toning out, units answering, size-ups on arrival, updates, units
clearing — plain language for fire and EMS, 10-codes for the police. Properties: **Dispatch terminal** on / off and its
position, **Calls when it is quiet** (how often calls come in when the town is quiet).

![An evening structure fire on the terminal](screenshots/cad.jpg)

## On scene

- **House fires** grow until the first engine puts water on them: the engine's crew runs a line from the yard, the
  ladder raises its aerial over the roof; flames and black smoke, then white steam once it is knocked down. The units
  stay until it is out; the ladder beds its aerial before it leaves.
- **Second alarm**: a house fire can get away from the first companies. Command strikes a second alarm, the fire flares up
  and the neighbouring county's engines, truck and medic come in lights and sirens, work it alongside the town's units and
  appear on the call's card. It needs **Units from other districts passing through** on.
- **Police pursuit**: a red sedan comes into town at speed with sheriff's cruisers on its tail and Air 1 overhead (its searchlight
  on the car at night). The radio calls the streets as it goes, traffic pulls over, and the town's patrols are sent to meet it where
  it finally stops at the curb. It needs **Units from other districts passing through** on.
- **Foot pursuit**: a patrol stops someone on the sidewalk and he runs — over the corners and across a street or two, the
  officer close behind. The partner takes the car round to cut him off, a second patrol is sent and sometimes Air 1 follows the
  runner. Caught, he goes down on his knees; a little later both walk to the car and it takes him to the station.
- **Crashes**: two wrecks near the crossing, steam from a radiator, cones; **car fires** burn until the engine's water
  puts them out and the car is left charred.
- **Crews** stand by their units: firefighters in tan turnout gear and yellow helmets (the nozzle crew holding the line toward
  the house), EMTs in navy with white sleeves, officers in dark uniforms and caps.
- **Onlookers**: the sidewalk in front of a burning house (and a crash's corner) is closed to people walking by — they turn
  back or cross over — and a few neighbours and passers-by stop to watch from across the street, some holding up a phone.
- **Transports**: medics take patients to the hospital's ER (in under the canopy), wait there a while and come home.

| A house fire at dusk | A crash at a crossing |
|---|---|
| ![House fire](screenshots/fire.jpg) | ![Crash](screenshots/crash.jpg) |

## Helicopters

- **Air 1** goes up on suspect searches (and sometimes on a burglary alarm): it orbits over the yards, and at night its
  searchlight sweeps the ground below. When the search is over it flies home, hovers over its pad and settles.
- **Medevac 1**: on a crash with someone trapped, the first unit in asks for it; it lands at the nearest landing zone
  (the high school field or the park lawn), dust blowing out under the rotor, and then flies the patient to the
  hospital's roof. Out-of-town requests take it off the screen and back with a patient.

| Air 1 over a night search | Medevac 1 at the park landing zone |
|---|---|
| ![Air 1](screenshots/heli.jpg) | ![Medevac 1](screenshots/medevac.jpg) |

## The dispatch board

The panel shows the clock, the day and the season, today's calls, the **load** and the sound, every unit and helicopter
as a status tile (its service's colour on the edge; green available, amber dispatched / en route, red on scene, blue
transporting) and the open calls as cards. Properties: **Show the panel**, its position, scale and **accent colour**.
With **Remember the CAD log and the day's calls** on, a restart keeps the call numbers running on, today's count, the
last radio lines and the load.

## How busy the town is, and the music

The **LOAD** on the panel (ROUTINE → BUSY → HEAVY → SURGE) is how busy the town is. By default it keeps a rhythm of its
own: every 4–10 minutes a new spell — quiet most of the time, busy often, now and then heavy, rarely a surge (shorter) —
and a heavy spell starts with a call within half a minute. The music then only moves the lights (below). Property
**What makes the town busy**: *Its own rhythm* (default; the music only on the lights) or *The music* (`?load=music` in a browser).

With *The music*, the music doesn't start a fight here: it sets how busy the town is. The longer and louder it plays,
the higher the load: it builds over a couple of minutes and calms down over a few in
silence. A heavy load means calls several times as often, up to six open at once, bigger ones (structure fires,
crashes with people trapped), more units from the neighbouring districts passing through and more traffic. Music in a
quiet town brings the first call within about 20 seconds.

The load builds and drains the same way in both modes: from a couple of minutes up, a few down.

The beat shows on the lights a few seconds into a track: the light bars swap sides on it and flare, a red or blue flash
lights the road by a unit on a run, the helipads' edge lights pulse, at night the windows breathe with the mids and the
signs catch the hi-hats, and the panel's 911 badge and stripe light up. The wallpaper learns the tempo, so the lights
keep time through a break and come a touch ahead of the analysis. The light bars follow the track: in a quiet part they
swap every other beat, in a chorus or a drop each beat with a quick triple strobe. A fire breathes with it (flames flare,
sparks fly up on the beat), the hoses' streams come in bursts, and Air 1's searchlight over a search jumps to a new spot
every fourth beat. Property **Light effects on the beat** (0 … 200 %; 0
keeps only the light bars swapping on the beat).

## Browser preview

Serve the folder (`python -m http.server 8766`) and open `http://localhost:8766/`. The ⚙ Settings drawer mirrors the
wallpaper properties and has a demo beat and an audio-file player. URL parameters: `?hour=22`, `?zoom=150`,
`?season=winter`, `?load=music`, `?demo=1`, `?ts=4` (time scale), `?gl=webgl2` (the WebGL 2 fallback instead of WebGPU), `?glow=0` (WebGPU without the dynamic lights).

## Tests

`powershell -ExecutionPolicy Bypass -File tools/test.ps1` runs the Playwright suite in Docker (the same image as CI).
