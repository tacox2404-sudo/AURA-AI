# Contracts: how the four areas talk to each other

Areas never import each other's files. They use **events** (bus), **services**
(provide/use) and **shared data shapes** below. If you add or change one, update this
file in the same pull request and tell the team.

## Data shapes

```js
User       = { id, username, avatar: Appearance | null }
Appearance = { skin, hair, hairColor, top, topColor, bottom, bottomColor, hat, hatColor, glasses }  // see src/world/avatar.js OPTIONS

House = {
  id, name,
  type: 'love' | 'friends' | 'family' | 'solo',
  vibe: 'cozy' | 'pastel' | 'modern' | 'retro' | 'nature' | 'night',
  ownerId, inviteCode /* housemates */, guestCode /* guests */,
  members: { [userId]: { role: 'owner' | 'housemate' | 'guest', name } },
  rooms: Room[],
  streak: { count, lastDay: 'YYYY-MM-DD' },
  cities: string[],          // for weather + clocks
  friendsCanVisit?: boolean, // owner switch (default off): accepted friends of the owner may join as guests
}
Room = { id, name, vibe, theme: { floor, wall, accent, wood }, size: [w, d], items: Item[] }  // theme, vibe and size can be changed by Building's 🎨 room tools at any time (size 5..14 per side, items always stay inside)
Item = { id, kind /* catalog id */, x, z /* grid cell */, rot /* 0-3 */, color? /* '#rrggbb', replaces the room accent on this item (Build 🎨) */, activity?, data?: { url?, label?, key? } }

Presence = { userId, name, avatar, roomId, x, z, sit?: 0 | 1, sy?: number /* seat height */, ry?: number /* facing, radians */ }
Message  = { id, houseId, userId, name, text, kind: 'text' | 'nudge' | 'system', at }
```

Activity state is stored with `backend.getState(houseId, key)` / `setState(...)`.
The default key is `<roomId>:<itemId>:<activityId>`, so every table, board and frame
has its own saved state. Win records are under the key `records`.

## Store (`ctx.store`)

`{ me, house, role, roomId, mode: 'play' | 'build' | 'help', players: Presence[] }`

`mode: 'help'` is set by Social while Pip's "What is this object?" is waiting for a tap: World then sends `world:tap` but does not walk or open the object.

## Events (`ctx.bus`)

| Event | Payload | Emitted by | Used by |
| --- | --- | --- | --- |
| `house:entered` | `{ house, role }` | Social | everyone |
| `house:left` | none | Social | everyone |
| `room:goto` | `{ roomId }` | anyone | World (switches room) |
| `world:tap` | `{ target: 'floor' \| 'item', cell: {x,z}, item?, room }` | World | Building (build mode) |
| `build:placing` | `{ kind, rot }` or `null` | Building (build mode: which catalog item the next floor tap places, and its turn) | World (draw a see-through ghost) |
| `build:select` | `{ itemId }` (`null` = nothing) | Building (the placed item being edited) | World (highlight it) |
| `item:activate` | `{ item, room }` | World (play mode) | Activities |
| `chat:message` | `Message` | Social | World (speech bubbles) |
| `points:award` | `{ amount, reason }` | anyone | Social |
| `points:changed` | `{ members, mine, streak }` | Social | top bar |
| `game:result` | `{ game, winnerId, players, draw, roomId }` | Activities | Social (points + records) |
| `live:<type>` | live event from another player | Social | the area that sent it |

Live events between players are sent with `ctx.use('live.send')({ type, ...payload })`
and arrive on every other device as `live:<type>`. Types in use: `house-updated`,
`chat`, `state`, `points`, `draw`, `emote` (World: `{ userId, emote: 'wave' | 'dance' | 'cheer' | 'jump' | 'laugh' | 'sleep' | 'heart' }`),
`together` (World: `{ userId, to, act: 'hug' | 'highfive' | 'hands-ask' | 'hands-yes' | 'hands-no' | 'hands-off' }`),
`pet` (World: where the house pet is, sent by the one device running its brain: `{ s: { roomId, x, z, y, ry, act, ball, fav }, happy }`), `pet-cmd` (World: `{ userId, cmd: 'pet' | 'sit' | 'spin' | 'fetch' | 'come', ball? }`),
`zone` (World: `{ userId, zone: '__roof' | '__den' | '__out' | null, x, z, sit, sy, ry }`: I'm on the rooftop, in the Game Den or outside, at this spot; presence can only name rooms, so it keeps me at the top floor's balcony door), `fireworks` (World: `{ seed }`, a fireworks show over the building),
`party` (World: `{ roomId, until }`, a dance party in that room until that time, 0 = stopped), `ghost-new` (World: someone left a memory ghost, reload them).

World also keeps `yard:best` = `{ football: { score, name }, golf: { strokes, name }, bowling: { score, name } }` (house records in the sports yard), `pet` = `{ happy: 0-100, at }` (the pet's happiness) and these `party:<roomId>` = `{ until }` (so late arrivals join the party) and
`ghosts` = list of memory ghosts `{ id, userId, name, avatar, roomId, msg, at, frames: [{ t, x, z, ry, sit, sy, e }] }` (max 3 per person, 12 per house).

Activities keeps `house:music` = `{ now: songId | null, songs: [{ id, by, service: 'spotify' | 'apple' | 'youtube', url, embed, title, at }], people: { [userId]: service } }`
(the Music room: the song on for the whole house, the house playlist, which music app each person uses). It reads World's `party:<roomId>` to play disco music during a party.
Activities also keeps `house:watch-party` = `{ on, id, title, kind: 'stream' | 'youtube' | 'file' | 'link', service?, videoId?, url?, fileName?, by, playing, pos, at, sentAt, act, actBy, hold? }`
(the watch party: everyone watches the same movie at the same time; "the movie was at `pos` seconds at time `at`"; `hold` = `{ missing: [userIds], votes: [userIds], why: 'lost' | 'left' }` while it is paused because someone dropped out: it resumes when they are back or when everyone still watching voted to go on), and sends the live event
`watch` (`{ key, act: 'react', emoji }` floating emoji, `{ act: 'hello' | 'here' | 'bye' }` who has the party open).

## Services (`ctx.use(name)(...)`)

| Service | Provided by | What it does |
| --- | --- | --- |
| `build.itemMesh(item, theme)` | Building | THREE.Group for a furniture item |
| `build.footprint(item)` | Building | `[w, d]` cells, after rotation |
| `build.itemDef(kind)` | Building | catalog entry |
| `build.makeHouse(answers)` | Building | starter house from onboarding answers |
| `build.houseTypes()`, `build.vibes()` | Building | lists for onboarding |
| `world.openWardrobe(firstTime)` | World | opens the wardrobe |
| `world.goToRoom(roomId)` | World | walk to that room for real (through doorways, up/down the spiral stairs, and the glass elevator for 2+ floors); `'__roof'` = the rooftop; false if there is no such room |
| `world.floor()` | World | `{ floor, floors, name }`: which floor I'm on (0 = ground floor). The house is shown as one building: `house.rooms` in order, 2 rooms per floor (the first room = the Entrance, on the ground floor; the top floor = Penthouse). Nothing is saved; `roomId` still means the room I'm in and changes when I walk through a doorway |
| `world.pet(cmd)` | World | ask the house pet to `pet`, `sit`, `spin`, `fetch` or `come` |
| `world.firstPerson(on?)` | World | first-person view on/off (toggles without an argument) |
| `world.roofUse(kind)` | World | walk to the rooftop and use `telescope`, `fireworks`, `hottub` or `lounger` |
| `world.walkToFriend(houseId)` | World | walk out of the front door, along the friends' street, to a friend's open house, then go in (uses `social.visit(houseId)` when Social provides it, else opens the Friends panel) |
| `world.playAt(id)` | World | walk to a game and start it: a Game Den station (`chess`, `checkers`, `flip`, `mancala`, `seabattle`, `dots`, `darts`, `connect4`, `tictactoe`, `draw`, `arcade`, `trophy`) opens that Activities game (key `house:den:<game>`); a yard game (`hoops` opens Hoops with key `house:yard:hoops`; `football`, `golf`, `bowling` and `trampoline` are played in 3D by World) |
| `world.party()` | World | start or stop a dance party in my room |
| `world.emote(id)` | World | play an emote on my avatar and show it to everyone (`wave`, `dance`, `cheer`, `jump`, `laugh`, `sleep`, `heart`) |
| `world.sitOn(itemId)`, `world.standUp()`, `world.isSitting()` | World | walk to a seat (sofa, chair...) in the current room and sit; stand up; am I sitting? Others see it through Presence `sit`/`sy`/`ry` |
| `house.save(house)` | Social | saves + tells everyone to reload |
| `live.presence(p)`, `live.send(e)` | Social | live connection |
| `chat.open()`, `chat.send(text, kind)`, `chat.nudge()` | Social | chat |
| `social.openPeople()`, `social.openMenu()`, `social.switchHouse()`, `social.signOut()` | Social | panels |
| `points.open()`, `points.standings()` | Social | scores |
| `activities.open(id, { item, room, key })`, `activities.list()` | Activities | open any activity |
| `social.openGuide()` | Social | Pip's guide menu (replay tour, explain room/object, cheat sheet) |

## Backend API (`ctx.backend`, same in demo and Supabase)

`mode`, `getSession`, `signUp`, `signIn`, `signOut`, `updateProfile`,
`listMyHouses`, `createHouse`, `getHouse`, `saveHouse`, `joinWithCode`,
`setMemberRole(houseId, userId, 'housemate' | 'guest') -> House`, `removeMember(houseId, userId) -> House`, `leaveHouse(houseId)`,
`sendFriendRequest(username) -> 'sent' | 'accepted'`, `respondFriendRequest(userId, accept)`, `removeFriend(userId)`,
`listFriends() -> [{ id, username, avatar, status: 'friend' | 'incoming' | 'outgoing' }]`,
`listFriendHouses() -> [{ id, name, type, vibe, ownerId, ownerName }]`, `visitHouse(houseId) -> { house, role }`,
`listMessages`, `sendMessage`, `getState`, `setState`, `addPoints`, `listPoints`,
`connect(houseId, me, { onPresence, onEvent }) -> { updatePresence, send, leave }`,
`generateRoom(prompt, catalogIds, activityIds)`, `linkPreview(url)`.

Member rules (demo and Supabase behave the same): housemates can promote/remove guests; only the owner
can demote/remove housemates; the owner can't be changed, removed or leave. After changing members,
send the existing `house-updated` live event so everyone reloads.

Friends: a request stays 'pending' until the other person accepts; if both people ask each other they become
friends right away. Declining or removing deletes the row. `removeFriend` also cancels a request you sent.

Visiting: houses stay private unless the owner sets `house.friendsCanVisit`. Then accepted friends of the OWNER can
`listFriendHouses()` and `visitHouse(id)`, which joins them as a guest (an existing member keeps their role).

Changing this API means changing BOTH `local.js` and `supabase.js` (lead only).
