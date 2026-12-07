# Palm Putt — Coconut Cove

A tropical 3D mini-golf game for one or two players. Every round generates a harbor, sun ruins and volcanic islands. Hole 1 is a short practice putt. The other seventeen fairways span roughly 30–65 metres and mix full-width channels, raised greens, pinball drums, conveyors, geysers, paired portals and moving machinery. Browse the course guide before you tee off.

[Play Coconut Cove on GitHub Pages](https://michaelpearcey.github.io/minigolf/)

## Play together

1. Open the published site and select **Play online → Create room**.
2. Copy the invite link and send it to your friend. They open it and select **Join**. They can also enter the eight-character code on the same site.
3. Keep both game tabs open. The host plays the pearl ball and the guest plays amber. Both can putt at once, and either can swing again when their own ball stops. Balls pass through each other. Once both players finish a hole, the host opens the next one. **Play a new course** generates another 18 after the final scorecard.

GitHub Pages serves the game. Each player connects over secure WebSockets on port 443 to `itty.ws`. The hosted relay forwards room handshakes, putter movements, shots and scores between the two players. Keep the room code between you and your friend. The host browser runs the ball physics. [Itty Sockets](https://ittysockets.com/)

If a join is interrupted, retry the same invite. An unconfirmed seat expires after ten seconds and the host keeps the same room code. After a round starts, a brief disconnect pauses play. Keep the tabs open while they reconnect. The guest can also refresh and rejoin from the same tab. The host holds the scorecard in memory, so refreshing the host starts a new session.

If both players are using a saved tab from the old version, refresh both tabs and create a fresh invite. On a network that blocks secure WebSockets, allow `wss://itty.ws` or try another network.

## Make a putt

- **Aim** with A / D, the left and right arrow keys, or the on-screen aim buttons. On a split green, your initial stance points toward the next striped run-up. From there it points toward the landing marks. On the final green it points toward the cup.
- **Inspect the hole** with V or **Course view**. Drag sideways to orbit and vertically to tilt. Scroll to zoom. Right-drag or Shift-drag to pan. On a touchscreen, drag with one finger to orbit and use two fingers to pan or pinch. **Find my ball** frames your lie, and **Fit hole** restores the whole view. Toggle the 25 cm contour lines to read the slopes. Press V to return to your putting stance.
- **Hold the left mouse button** on the green and draw the mouse to the right by at least 19 screen pixels. Start near the middle of the screen to leave room for your swing.
- **Sweep left through your starting point** while still holding. The club strikes as it crosses the ball. Releasing early cancels the swing. Crossing more than 43 pixels above or below the starting line misses the ball and costs no stroke.
- **Shape the shot** by curving the backswing and returning on a different path. An ordinary mouse supplies movement samples, so the game models a virtual wrist. Its backswing direction and impact offset set the face angle. The approach vector supplies the angle of attack in the plane of the green. The wheel or Q / E adds fine face adjustment.
- **Read the impact meter.** Speed comes from the final 60 milliseconds of the forward stroke, measured at contact. Launch direction weights the face angle 76% and the approach angle 24%. Face-to-path difference produces sidespin, which bends the early roll and affects rail rebounds.

**Terrace jumps.** Some channels cut across the entire fairway. Set up between the two rows of stripes, then make a firm sweep up the ramp toward the white landing marks on the next green. Hole 2 introduces the first crossing. Four holes have two successive jumps to reach the top green. A splash returns the ball to its previous lie and the stroke counts. Smaller inset pools still have a dry route around them.

**Trick shots.** A pinball drum gives a lively rebound. Carved idols and mooring posts offer solid bank shots. Belts accelerate the ball in the direction of their treads, and geysers toss it into the air. Roll through a portal arch to emerge from its matching ring on the same terrace. Paddles slide, spin, swing and orbit while you line up a shot. Curved tubes, water ramps and rolling banks also appear throughout the round.

The ball can ride a bank, go airborne, bounce, catch the cup wall, or roll around the lip and come back out. A ball scores when it reaches the cup floor. Each player has a 12-stroke cap per hole. The lowest 18-hole total wins. The scorecard keeps the last completed round on each device.

## Test locally

Open a terminal in the extracted game folder. With Python installed, run

```sh
python -m http.server 8000 --bind 127.0.0.1
```

Open [the local game](http://127.0.0.1:8000/). Two browser windows on the same computer can exercise the room flow. For a friend on another computer, share the **published** game’s invite link.

## Source

- `js/layouts.js` generates a course from the host’s round seed. Its terrain sampler supplies the elevation and surface normal used by the renderer and physics.
- `js/course.js` advances both spheres and the hole clock at 240 Hz. The host resolves contact with the rounded cup lip, solid tube walls, water banks and moving paddles. `js/hazards.js` supplies shared obstacle geometry and paddle poses.
- `js/world.js` renders the separate island decks, cliff faces, putter and cameras. `js/adventure-art.js` and `js/expedition-art.js` build the playable obstacles. `js/scenery.js` and `js/landmarks.js` build the beach, harbor, ruins and volcano scenery. `js/inspection.js` handles course-view gestures.
- `js/app.js` handles mouse sampling, the interface, audio and round synchronization. `js/network.js` manages two-player rooms.
- Three.js is vendored under its included MIT license. Bricolage Grotesque and DM Sans are included under the SIL Open Font License.
