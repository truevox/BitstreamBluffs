# Bitstream Bluffs — Steam Coming Soon copy (English / DRAFT)

**Status:** Draft for owner approval and Steamworks review. No Steam page or final subtitle exists yet. This draft sells the playable Ride core; it must not claim that the Lab, Idle/Autopilot, public competitions, cloud saves, Steam achievements, Steam Deck verification, or a packaged Steam build already exist.

## Product title

**Bitstream Bluffs** (working Steam title; searchable subtitle **OWNER DECISION PENDING**, do not append a placeholder to the game name in Steamworks).

## Short description

Outrun a wall of corrupted code in a neon downhill sledder. Land outrageous flips, corkscrews and helicopter tricks; dodge hazards, master seeded mountains and race your own ghosts for a better run.

## About This Game

### THE MOUNTAIN IS GLITCHING. KEEP RIDING.

You're a tiny sledder with a very big problem: the mountain keeps changing, the hazards don't care about your score, and a wall of corrupted data is eating the world behind you.

**Bitstream Bluffs** is a fast, physics-driven 2D arcade sledder. Push for distance, improvise tricks on the fly, and learn when to take a risk—and when to just survive another hill.

### YOUR SLED. YOUR BAD IDEAS.

Hop over trouble, tuck for speed, flip and corkscrew for combos, helicopter through the air, and use your parachute or airbrake when the next landing looks questionable. The mountain rewards nerve, timing and experimentation; it also remembers your mistakes.

### ONE MORE RUN IS NEVER JUST ONE MORE RUN.

Ride reproducible seeded courses, chase your own Best and Latest ghosts, tackle daily runs, and explore distinct mountain biomes joined by glitchy arcade bridges. Earn local progression and customize your kit as you improve.

### A LIVE ARCADE, NOT A STILL BACKDROP.

Neon scenery, CRT-styled menus and music-reactive presentation make every run feel like you're sledding through a malfunctioning arcade cabinet. The original soundtrack reacts to gameplay and the changing world.

### MUSIC BY MAXI

The soundtrack is sung by **Maxi**, the game's virtual host and resident singer. She's an AI-generated virtual artist with a fully synthetic voice, and the soundtrack follows her through every biome. Listen to the full launch soundtrack via the YouTube link on this page.

All screenshots are captured from the actual game.

**Early Access direction:** More ways to play are in active development. The Evolution Lab and frozen-brain Autopilot are **planned**, not features of the present playable Ride pre-alpha. Their inclusion, exact scope and schedule are not confirmed until a tested Steam build exists. No release date or availability claim is made in this draft.

**Screenshot claim:** the line "All screenshots are captured from the actual game." must stay true. Upload only files listed in the screenshot manifests (`syntheticGameplay: false`), never capsule composites or edited images. Today's captures are scripted runs, so do not say "real play sessions" unless you recapture from human play.

## Store page links (Store Page Editor → Basic Info)

Steam forbids links in **About This Game**, including written-out addresses like "youtube dot com". So the description above names Maxi in words only, and the playlist goes in the **Basic Info** social link field:

- **YouTube:** `https://www.youtube.com/playlist?list=PLKp-4GRgvkqk` (Maxi's Launch Soundtrack). If the field accepts only a channel URL, use the channel that hosts this playlist. The copy says "the YouTube link on this page", so it works either way.

The same URL is the `MAXI_SOUNDTRACK_URL` constant in `src/ui/ExternalLink.js`. The in-game Music Library opens it, and the desktop shell allow-lists it in `desktop/externalLinks.cjs`.

## Steam tags to evaluate, NOT blindly publish

Arcade; 2D; Physics; Racing; Score Attack; Singleplayer; Procedural Generation; Retro; Replay Value. Confirm these are selectable Steam tags and prioritize by actual store-search fit once the store identity is known. Do not mark Multiplayer, Online PvP, Steam Cloud or Steam Achievements without implemented evidence.

## Facts to re-check on the exact Steam candidate build

| Draft copy element | Evidence now | Required before publication |
|---|---|---|
| 2D physics sledding and tricks | `README.md` Playable Now; `src/scenes/RunScene.js`; `src/entities/Sled.js` | Desktop Steam/Electron build running same controls |
| Procedural seeded courses and multiple biomes | `src/systems/TerrainGenerator.js`; `src/data/biomes/` | Exact captured screenshot provenance, build parity |
| Best / Latest ghosts | `README.md`, local replay code | Working persistence/controls in packaged build |
| Daily runs / local progression | `src/systems/DailyPatch.js`, profile systems | Correct wording for economy at launch |
| Music-reactive presentation / soundtrack | `README.md` soundtrack section, actual game audio code | All tracks, streaming/offline rights and shipping path cleared |
| Evolution Lab / Autopilot | **not playable** according to `README.md` and current Phase 0 learning plan | Never present as working, or use as screenshots, until actual tested shipping functionality |

**Copy rule:** The product's recognizable hook is an immediate, playable downhill arcade game. The future AI Lab is a second hook only after it passes honest learning and playtest gates. Do not put a fake trained brain in the first five images.
