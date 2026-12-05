# Palm Putt — Coconut Cove

A two-hole 3D mini-golf game for desktop browsers. Play solo or invite one friend to a turn-based round. Palm Straight is an open par 2. Pebble Pass is a par 3 with a stone bumper you can skirt or bank around.

[Play Coconut Cove on GitHub Pages](https://michaelpearcey.github.io/minigolf/)

## Play together

1. Open the published site and select **Play online → Create room**.
2. Copy the invite link and send it to your friend. They open it and select **Join**. They can also enter the eight-character code on the same site.
3. Keep both game tabs open. The host takes the first stroke. Players alternate until both finish each hole. The host opens the next hole and can start a rematch after the final scorecard.

**GitHub Pages handles hosting. You can test online play without a Cloudflare account or your own backend.** The game contacts the free public PeerJS Cloud signaling service to introduce the two browsers. WebRTC carries the game data, and the host browser runs the shared simulation. The two balls can pass through each other so the other player’s ball never blocks a shot.

Some corporate networks, VPNs and restrictive NATs prevent direct WebRTC connections. If a valid room keeps timing out, try a different network. Supporting relay-only connections requires a TURN provider. Add that provider’s ICE configuration in `js/network.js` and obtain any short-lived credentials at runtime. Keep permanent relay secrets out of a public repository. Room creation also depends on the signaling service being reachable. [PeerJS connectivity FAQ](https://peerjs.com/client/faq)

## Make a putt

- **Aim** with A / D, the left and right arrow keys, or the on-screen aim buttons. Each new stance initially points at the cup. On Pebble Pass, aim to one side of the stone.
- **Inspect the hole** with V or **Course view**. Drag to orbit. Return to **Putting view** for the stroke.
- **Hold the left mouse button** on the green and draw the mouse to the right by at least 19 screen pixels. Start near the middle of the screen to leave room for your swing.
- **Sweep left through your starting point** while still holding. The club strikes as it crosses the ball. Releasing early cancels the swing. Crossing more than 43 pixels above or below the starting line misses the ball and costs no stroke.
- **Shape the shot** by curving the backswing and returning on a different path. An ordinary mouse supplies movement samples, so the game models a virtual wrist. Its backswing direction and impact offset set the face angle. The approach vector supplies the angle of attack in the plane of the green. The wheel or Q / E adds fine face adjustment.
- **Read the impact meter.** Speed comes from the final 60 milliseconds of the forward stroke, measured at contact. Launch direction weights the face angle 76% and the approach angle 24%. Face-to-path difference produces sidespin, which bends the early roll and affects rail rebounds.

Scores count strokes, with a cap of 12 strokes per player per hole. The lowest two-hole total wins. The scorecard keeps the last completed round on each device.

## Test locally

Open a terminal in the extracted game folder. With Python installed, run

```sh
python -m http.server 8000 --bind 127.0.0.1
```

Open [the local game](http://127.0.0.1:8000/). Two browser windows on the same computer can exercise the room flow. For a friend on another computer, share the **published** game’s invite link.

## Source

- `js/course.js` defines the holes, score progression, fixed-step ball physics, spin, cup capture and collisions.
- `js/world.js` renders the course, ocean, lighting, putter and cameras. `js/scenery.js` builds the curved tropical plants and resort props.
- `js/app.js` handles mouse sampling, the interface, audio and round synchronization. `js/network.js` manages two-player rooms.
- Three.js and PeerJS are vendored under their included licenses. Bricolage Grotesque and DM Sans are included under the SIL Open Font License. License files accompany the libraries and fonts.
