# Palm Putt — Coconut Cove

A tropical 3D mini-golf game for one or two players. Each shared seed builds an 18-hole course across the harbor, sun ruins and volcanic islands. A short opening putt leads into offset gates, branching lanes and elevated greens. Browse the course guide to see the route through each hole.

[Play Coconut Cove on GitHub Pages](https://michaelpearcey.github.io/minigolf/)

## Play together

1. Open the published site and select **Play online → Create room**.
2. Copy the invite link and send it to your friend. They open it and select **Join**. They can also enter the eight-character code on the same site.
3. Keep both game tabs open. The host plays the pearl ball and the guest plays amber. Both can putt at once, and either can swing again when their own ball stops. Balls pass through each other. Once both players finish a hole, the host opens the next one. **Play a new course** generates another 18 after the final scorecard.

GitHub Pages serves the game. Each player connects over secure WebSockets on port 443 to `itty.ws`. The hosted relay forwards room handshakes, putter movements, shots and scores between the two players. Keep the room code between you and your friend. The host browser runs the ball physics. [Itty Sockets](https://ittysockets.com/)

If a join is interrupted, retry the same invite. An unconfirmed seat expires after ten seconds and the host keeps the same room code. After a round starts, a brief disconnect pauses play. Keep the tabs open while they reconnect. The guest can also refresh and rejoin from the same tab. The host holds the scorecard in memory, so refreshing the host starts a new session.

If both players are using a saved tab from the old version, refresh both tabs and create a fresh invite. On a network that blocks secure WebSockets, allow `wss://itty.ws` or try another network.

## Make a putt

- **Look around** by moving your mouse. The camera orbits your ball while you line up or watch it roll. Click the green if prompted to capture the mouse. Scroll to zoom, press C for elevation contours, or Home to return behind your putting line. Esc frees the cursor.
- **Aim** with A / D, the arrow keys, or the on-screen buttons. The dotted line shows the direction your putter faces. F aligns the putter with the direction you’re looking.
- **Hold the left mouse button** to plant the camera. Draw the mouse away from the dotted line by at least 19 pixels, then sweep through your starting point along the line. From behind the ball, draw down and swing up. From the left side of the ball, draw right and swing left. The stance display follows intermediate angles too. Releasing early cancels your stroke.
- **Shape the shot** by curving your backswing and changing your return path. Your movement in the last 60 milliseconds sets impact speed. Face angle and the angle of attack control launch direction and sidespin. Q / E fine-tunes the face. Missing your starting line by more than 43 pixels costs no stroke.
- **Press Tab** to open the scorecard and Tab again to return. Each player has a row on the front and back nines. The card shows live stroke counts, Out, In and the round total. The lowest completed 18-hole total wins. Each device keeps the last completed scorecard.
- **On a touchscreen**, drag to look and pinch to zoom. Hold one finger still for a moment to plant your stance, then draw back and swing through.

## Read the course

The seed sets the order, handedness, dimensions and approaches of the course modules. A breakwater leaves an opening at one end. A moving arm guards one lane while another stays open. Tubes, belts and portals offer shortcuts. Drums and gate posts give you a bank shot around a bend. The course guide and the note beside each hole name describe its route.

On Lantern Lookout, stage at the foot of the ramp, then make a firm shot to land on the elevated green. On Beacon Relay and Summit Signal, land on the first court and line up again for the upper one. You can run around the base of a platform, hit its wall, or roll off the edge. The cup sits on the playable surface of the upper green. Some holes have a water carry, a choice of two launch ramps, or a steam vent up to the flag.

The ball can ride a bank, go airborne, bounce, or roll around the lip and back out. A splash returns the ball to its previous lie and the stroke counts. Each player has a 12-stroke cap per hole.

## Test locally

Open a terminal in the extracted game folder. With Python installed, run

```sh
python -m http.server 8000 --bind 127.0.0.1
```

Open [the local game](http://127.0.0.1:8000/). Two browser windows on the same computer can exercise the room flow. For a friend on another computer, share the **published** game’s invite link.

## Source

- `js/layouts.js` generates a course from the host’s round seed. Its terrain sampler supplies the elevation and surface normal used by the renderer and physics.
- `js/course.js` advances both spheres and the hole clock at 240 Hz. The host resolves contact with the rounded cup lip, solid tube walls, water banks and moving paddles. `js/hazards.js` supplies shared obstacle geometry and paddle poses.
- `js/world.js` renders the island decks, cliff faces, putter and free-orbit camera. `js/adventure-art.js` and `js/expedition-art.js` build the playable obstacles. `js/scenery.js` and `js/landmarks.js` build the beach, harbor, ruins and volcano scenery. `js/inspection.js` handles clubhouse preview gestures.
- `js/platforms.js` supplies matching platform footprints and surface heights to physics and art.
- `js/mouse-look.js` handles capture and touch gestures. `js/stance.js` projects strokes into the view. `js/scorecard.js` builds both nines.
- `js/app.js` handles impact timing, audio and round synchronization. `js/network.js` manages two-player rooms.
- Three.js is vendored under its included MIT license. Bricolage Grotesque and DM Sans are included under the SIL Open Font License.
