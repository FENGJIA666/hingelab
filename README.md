# HingeLab

HingeLab is a browser-based cube-net puzzle for geometry learners. Predict whether six squares will fold into a cube, trace each tile through the fold, and move one square to repair an overlap.

In the first challenge, watch squares 1 and 6. Move square 6 below square 3 and compare their paths on the next fold. The Shape atlas lets you take any of the 35 connected six-square shapes into the studio.

## Run locally

Serve the project folder with any static web server. With Python 3, run `python3 -m http.server 8000` and open [localhost:8000](http://localhost:8000/).

## Check the geometry

Run `node --test tests/engine.test.mjs` with Node.js 22.7 or later. One test enumerates all 35 six-square shapes up to rotation and reflection. A second method starts from a folded cube and unfolds the 384 spanning trees of its face-adjacency graph. Both methods produce the same 11 cube nets. Other checks verify that the squares stay rigid and that each modeled hinge stays attached throughout the fold.

## Credits

Created for IdeaLab Hacks with OpenAI Codex as a tool for design, implementation, tests, and submission materials. DM Sans and Instrument Serif are distributed under the [DM Sans license](assets/fonts/DM-Sans-OFL.txt) and [Instrument Serif license](assets/fonts/Instrument-Serif-OFL.txt).
