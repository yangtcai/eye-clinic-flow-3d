# 3D Eye Clinic Flow Simulator

[**Open the live simulator**](https://yangtcai.github.io/eye-clinic-flow-3d/) · [English](https://yangtcai.github.io/eye-clinic-flow-3d/?lang=en) · [中文](https://yangtcai.github.io/eye-clinic-flow-3d/?lang=zh) · [Download the standalone HTML](https://github.com/yangtcai/eye-clinic-flow-3d/raw/main/index.html)

Explore how patients move through an ophthalmology clinic. Edit one route or simulate up to 30 patients on the same floor. Change which tests they need, when they arrive, and how many patients each station can serve. Replay the result to see where queues form.

[![Three patients at the clinic entrance, with the route editor and both AI rooms visible](docs/clinic-flow.png)](https://yangtcai.github.io/eye-clinic-flow-3d/)

Use **中文** or **English** in the top bar to switch languages during playback or while editing. The browser remembers your choice. Both languages share the same plan, and your custom names stay as entered. Use the language links above to share a specific starting language.

## Try a three-patient scenario

1. In **Group Simulation**, open **Wait & Release** and choose **Intake rush**. This starts all three patients together and sets pre-consultation to one patient every 15 seconds.
2. Click **Apply** and press **Space** to play. With the sample routes, one patient is served while the other two wait.
3. Open **Queue Analysis**. Select the peak on the timeline to see who was waiting and where. Compare the total wait by station and by patient.
4. Keep the same tests and service times. Try **After previous exam**, then **After previous exit**. Compare the peak queue and finish time across runs.

The first rule releases the next patient when the previous patient finishes their final exam room visit. The second waits until the previous patient completes the entire route. Add a stop with **After Visit** to see how that changes the result.

## Plan a visit

| Location | What you can change |
| --- | --- |
| Pre-consultation | Set capacity and service time. Hold patients at the desk or the entrance and release them manually or after a selected event. |
| AI Screening Room 1 | Choose visual acuity, eye pressure, and fundus exams. |
| AI Investigation Room 2 | Choose ultrasound, fluorescein angiography, FV, and OCTA. |
| Exam Rooms 1 and 2 | Select either room or visit both in sequence. |
| After the exam | Add, move, or reorder stops and choose the final exit. |

Use **Assign Tests** to edit several patients together. In **Equipment**, add a device and mark where the patient should stand. In **Single Route**, edit a route template, move stops and bends, and adjust walking speed. Switch to **Top View** to compare a route with the CAD layer or **Follow** to track one patient.

## Save and share

**Save Plan** stores a scenario in the current browser. To share a scenario or compare alternatives, choose **File → Export Plan (JSON)**. Another person can load that file through **File → Import Plan (JSON)**. Each person edits their own copy.

The simulation tracks planned holds separately from time spent in a queue. The floor geometry, walking speeds, and service times are illustrative. Use the results to compare scenarios with the same assumptions.

## Run and develop locally

Open the bundled `index.html` in a browser with WebGL 2. It includes the floor plan, styles, application code, and rendering libraries. It works offline.

To edit the source, serve the `public` directory with Python 3 and open [the local preview](http://127.0.0.1:8000/).

```sh
python3 -m http.server 8000 --bind 127.0.0.1 --directory public
```

Run the simulation tests with Node.js 22.7 or later. To publish changes, rebuild the root HTML file with Python 3 and [esbuild](https://esbuild.github.io/) on your PATH, then commit the rebuilt file alongside the source.

```sh
node --test tests/*.mjs
python3 build.py
```

GitHub Pages serves the root of `main`. The renderer uses [Three.js](public/vendor/LICENSE) and the interface uses [Lucide icons](public/vendor/LICENSE-lucide). Their license notices are included in the standalone file.
