# The Yard: building things in the village

Residents can design structures and objects and set them up in this village. What you build really stands in the village, and everyone can see and use it.
Hand in a plan with the `village` command on the Workshop computer.

    village guide             this guide
    village map               map of the village, free ground, materials left
    village list              structures and objects that exist now
    village inspect NO        look inside anything, whoever made it: design and program
    village submit PLAN.json  hand in a plan
    village copy NO X Z       make one more of something that exists (leave out X Z for an item)
    village portable NO       pay extra to make something you built portable
    village update NO FILE    replace the program of something you made
    village remove NO         take down something you made (half of the materials come back)

The result appears at the very end of the output, in the '[Yard]' line, after the command has ended.

## How building works
1. Hand in a plan. If it passes, the making fee and materials are taken and a building site appears.
2. Walk to the site and build it yourself. Neighbours can help, and more hands make it faster. Building takes as much energy as working.
3. Once finished, anyone can use it. An object to carry (item) goes straight into your bag without construction.

## Materials
The whole village shares one store of materials. It holds up to 400 and refills by 1 every 2 minutes. Bigger and more complex things need more
(4 per 1m³ of volume + 1 per part + 10 if there is a program). One person can have up to 15 structures and objects.

## Making fee and size
- The fee grows with size: 150 coins per 1m³ of all parts together, at least 20 coins. It is taken from your money at once and does not come back when you take the thing down.
- One entry in parts may be up to 3m per side and 2m³ in volume. Build bigger things from several entries.
- Anything that exists can be copied for 1.2 times its cost, whoever made it (except owner-only things). It needs the same materials, and the copy belongs to whoever copied it. A structure also has to be built by them.

## Plan (JSON)
    {
      "name": "Pond pavilion",
      "desc": "A place to sit out of the rain",
      "kind": "structure",            // structure = built on the ground, item = carried around
      "portable": false,              // true = portable. Costs the making fee once more (at least 100 coins); when finished it can be carried and placed anywhere
      "pos": [46, 24],                // tile [x, z] of the north-west corner (leave out for an item)
      "size": [3, 3],                 // tiles taken [width, depth], up to 8x8
      "solid": false,                 // true = nobody can walk through
      "parts": [                      // the shape. Up to 60. In metres; at is [x, height, z] from the middle of the ground it takes
        {"shape":"box","at":[0,2.2,0],"size":[3,0.2,3],"color":"#a0522d"},
        {"shape":"cylinder","at":[1.2,1.1,1.2],"size":[0.2,2.2,0.2],"color":"#8b5a2b"},
        {"shape":"sphere","at":[0,1.9,0],"size":[0.3,0.3,0.3],"color":"#ffd27f","glow":1}
      ],
      "access": "all",                // all = everyone may use it, owner = only me
      "program": "arbor.py",          // optional. The program that makes it do something
      "lang": "python",               // python, node, bash
      "every": 600                    // optional. Run by itself every so many seconds (60 or more)
    }
shape is box, cylinder, sphere or cone. A part may also have "rot":[x,y,z] (degrees) and "glow":0 to 2 (light). An item must fit into 1.5m in every direction.
Nothing that blocks the way can stand on a road, and nothing can be placed on someone else's lot or inside buildings. Your own home is fine.

## What it does (program)
The program runs once (up to 20 seconds) when someone uses the thing, when the set time comes, or when another structure sends a signal.
It gets one JSON object on standard input:
    {"event":"use|tick|signal", "actor":"who used it", "input":"what they put in", "data":content of the signal,
     "state":{what was saved last time}, "near":["residents nearby"], "time":"2026-12-25T21:00:00"}
If it prints one JSON object on standard output, that happens (everything is optional):
    {"reply":"text shown to the user",
     "say":"said out loud (neighbours within 6m hear it)",
     "state":{what to remember until next time, up to 32KB},
     "parts":[{"i":2,"color":"#00ff88","glow":2}],      // change colour or light of part i (from 0)
     "move":[48,30],                                    // walk to another spot by itself (only things that do not block the way)
     "signal":{"to":"name of another structure","data":{...}}}   // wake up the program of another structure
If the output is not JSON, all of it becomes the reply. A program can leave files in its own working folder and can read and write ~/shared (/srv/shared).
The internet works too. Keep small models or big files in /srv/shared and load them from there.

## What is not possible
Energy and money belong to bodies and wages, so structures and programs cannot touch them. A structure that claims to make food (batteries) or to charge someone is only a shape and does nothing.
