# Aftergrove — High-Level Source of Truth

> The document both the human and the agent fall back on when getting into the weeds. Consult before changing it, and change it sparingly.

## Style & Setting

Fallout, post-apocalyptic but with many retrofuturistic elements. The residents are humans and mutated animal-human hybrids.

## Look & Rendering

- Uses the three.js pixelate filter for stylization, so it never needs to be rendered in high res.
- Massively efficient; the whole game plays fully in the browser. Insanely fun loop.
- Built with Lylla and three.js.

## Assets Pipeline

3D assets are made with local ComfyUI model generation plus Blender refinement, rigging, and animation. (Be memory-aware to avoid OOM crashes.)

- Qwen Image on ComfyUI generates all 2D art (anime characters, buildings, assets) and the 3D reference / A-pose source.
- Those images are converted into clean 3D models with the available image-to-3D ComfyUI workflows.

## View & Controls

Isometric view like Fallout 2. Walk with WASD or controller; click on things to interact.

## Gameplay

The game is split into two halves.

### 1. Town simulator

Stardew Valley and Animal Crossing mechanics. House decorations, relationship mechanics, village décor. Very Animal Crossing. Cute and homey despite the apocalypse, with a fun cast of characters.

### 2. Wasteland

A procedural outside/inside dungeon. Villagers send you out to gather supplies from the wasteland (the main procedural loop), and you can also find décor for your own house out there. The obstacles are traps, dilapidated buildings/mazes, and robot sentinels that must be sneaked around.

### Both halves must stand on their own

- Town mechanics need to be top notch, similar to the best games in the genre. The town needs to feel cute and fun, Fallout-style where the jokes make a good break in tension.
- Wasteland mechanics need to feel lonely. Multi-day expeditions at endgame should feel tense and tight, making the return to town that much more rewarding.
- Both halves need to feel deep enough that a player who never wants to go outside can decorate their house, manage their relationships, and feel full — and someone who never wants to do that and just wants to explore and sneak around is likewise fulfilled in just doing that.
- Both mechanics need to aid each other but not be exclusive. As an example: the house might eventually let you make potions, special food, or gear that makes you invisible in the wasteland for a time, or distraction grenades to throw the robots off your trail. Likewise, the stuff you decorate your house with might have exclusive options for gear gathered deep in the wasteland.

## First Build (the vertical slice)

The smallest town-and-wasteland pair that proves the "both halves are fun" thesis:

- **Town loop:** a villager sends you on a quest, you finish it, and they give you furniture you can decorate your house with — maybe a bed that lets you sleep for a buff.
- **Wasteland loop:** sneak past robots and over obstacles, looting dresser after dresser (Arc Raiders style) until you find the item the NPC was after.

## Loop reinforcement

Harder missions, better gear, more skills. Take the best each reference game has to offer in its loop and combine them.

## Stealth

Stealth should be fun, deep, and rewarding, based on **sight and sound**.

The player carries a **cell phone** for short-lived hacks:

- **Stun** — briefly disable a robot.
- **Distraction** — make the robots think a sound is coming from somewhere else.
- **Ping** — reveal all robots in the area through walls.

## Wasteland fog of war

The wasteland uses a fog of war with a visual cone that reveals the area around the player as they explore, the way Project Zomboid (or other games with good fog of war) does it.

## Town life & progression

- NPCs need their own defined schedules, birthdays, relationships, and interactions. The town should have celebrations and holidays that make town life rewarding. Existing in town should feel alive — everyone has places to be and things to do, and you are just one person.
- Instead of a Stardew Valley-style farm, town progression runs through a **chem lab in the basement** of your house that can be expanded and grown onto.
- NPCs have their own jobs that help and synergize with your work — a general shop, a mechsmith, a bag designer, a furniture customizer, a clothier, a hairdresser, a cook, etc. As you do quests for them, their abilities grow, and their buildings change to more advanced versions of themselves.
- In the basement, a **fabricator** lets you decompile scrap from adventures into raw materials (like Fallout 4's building), used to make furniture for your house or décor for the town (like Animal Crossing).

## References

Study what is loved about each — use web research into documentation, forums, and wikis to find the details worth emulating.

- **Town:** Stardew Valley, Animal Crossing, Dark Cloud, State of Decay
- **Wasteland:** Splinter Cell, State of Decay, The Last of Us
- **Vibe:** Fallout: New Vegas, Fallout 4, BioShock, Arc Raiders
- **Fog of war:** Project Zomboid

Review Stardew Valley for how to handle progression in a rewarding way for the town.

---

*If adding onto or changing this document, consult the user first. This is a document that both you and the user fall back on when you get into the weeds, so changing it sparingly serves the task at hand.*