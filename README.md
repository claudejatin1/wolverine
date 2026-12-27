# Ashen Talon

A third-person claw-combat action game that runs in the browser on phones and computers. It is an original work: hero, story, characters, levels, moves and music were made for this game.

You are Corin Ashe, a mine rescuer who was buried at Halden Deep and came back with living cinderglass in his arms. Halcyon has kept him in cell nine for six months. Tonight the door is open.

## Run it

Browsers block JavaScript modules on `file://`, so use any static web server from this folder:

```sh
python3 -m http.server 8000     # then open http://localhost:8000
# or
npx serve
```

There is no build step. To host it, upload the folder to any static host, such as GitHub Pages. It needs a browser with WebGL 2.

## Install it

On the hosted page, choose **Install app** or **Add to Home screen** in the browser menu. On an iPhone use Share, then *Add to Home Screen*. The game gets its own icon, opens full screen and works offline.

`manifest.webmanifest`, `icons/` and `sw.js` make this work. `sw.js` fetches new files whenever there is a connection, so it needs no change when the game is updated.

## What is in it

- **Story:** seven missions with checkpoints, dialogue and four bosses.
- **Survival:** endless waves on three maps, a boss every fifth wave, and a top ten kept on the device.
- **Free roam:** patrols, hidden places, collectible shards and a sparring partner.
- **Environments:** Halcyon Deepworks (industrial), Skarn Woods (snow), Meridian (night city).
- **Progression:** levels, ten upgrades, saved in localStorage.
- **Settings:** five graphics presets plus individual controls, key bindings, touch layout, volumes, difficulty and reduced violence.

## Controls

| Action | Keyboard and mouse | Touch |
| --- | --- | --- |
| Move, sprint | WASD, Shift | Drag left side, push further |
| Look | Mouse | Drag right side |
| Light, heavy attack | Left, right click | Light, Heavy |
| Jump, double jump | Space | Jump |
| Dodge, block | Q, E | Dodge, Block |
| Overburn, then Ash Nova | R | Burn |
| Finisher, interact | F | Finish |
| Surge heal | H | Heal |
| Crouch, lock on | C, middle click | Crouch, Lock |
| Blades out or in | X | automatic |
| Pause | Tab or Esc | Pause button |

A standard gamepad also works.

## Source

`src/GameEngine.js` owns the loop and connects the systems. Each system has its own module: `PlayerController`, `PlayerCombat`, `CharacterAnimation`, `EnemyAI`, `BossController`, `WorldManager`, `CameraController`, `MobileControls`, `InputManager`, `HealthSystem`, `RegenerationSystem`, `ProgressionSystem`, `MissionManager`, `AudioManager`, `UIManager`, `SaveManager`. Levels are in `src/levels`, and mission scripts are in `src/Story.js`.

`tools/` holds the scripts that prepared the character and animation data. The game does not need them.

See [CREDITS.md](CREDITS.md) for third-party assets.
