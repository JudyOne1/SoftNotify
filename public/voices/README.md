# SoftNotify voice packs

The renderer plays only pre-generated `.ogg` clips from this directory. A pack contains
`manifest.json`, license notices, and `clips/<clip-id>.ogg`. Missing clips are ignored and
the normal notification sound still plays.

The local `softnotify-zh-calm` clips are development assets generated under `F:\TTS`.
They are ignored by Git until they are regenerated from a voice reference that is licensed
for redistribution.
