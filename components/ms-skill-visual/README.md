# ms-skill-visual

Pure presentation components for M8.1. `ms-morph` renders a projected morph
action frame inside the stable player world item; `ms-effect` renders a
projected, player-following effect frame directly in the scene. The subsystem
owns all clocks and supplies `frame-index`/`elapsed-ms`; these elements only
load, cancel, decode and paint immutable Content resources.
