# The Horcrux Hunt · Partyvorous

A realtime scavenger-hunt app with three surfaces:

| Route         | Who                 | What                                                                 |
| ------------- | ------------------- | -------------------------------------------------------------------- |
| `/play`       | Players             | Name + number + team + team password → clues, hints, powers, queue    |
| `/volunteer`  | Volunteers          | Name + number → location + location password → serve teams, award points |
| `/admin`      | Control room        | Events, teams, hunt content, powers, points, live queues, freeze      |

Stack: React + Vite + TypeScript + Tailwind v4, Supabase (Postgres, Realtime, Auth).

## Setup

1. **Create a Supabase project.** For the event itself use the Pro plan, because free projects pause when idle.
2. **Run the migrations** in `supabase/migrations/` in order (`0001` → `0022`) in the SQL editor.
3. **Realtime:** Project Settings → Realtime → enable **Allow public access**. The app only broadcasts empty "something changed" pings, so no data leaks. If broadcasts fail, every screen still polls every 10 to 20 seconds.
4. **Admins:** Authentication → turn **off** "Allow new users to sign up", then add each control-room user by hand (email + password). Any signed-in user is a full admin.
5. **Env:** `cp .env.example .env` and fill in the project URL and the public key (`VITE_SUPABASE_PUBLISHABLE_KEY`, or the older `VITE_SUPABASE_ANON_KEY`).
6. `npm install && npm run dev`

## The player screen

- **Lean clue list:** each clue is one row, "Clue 1", "Clue 2", with a small status mark (done with points, skipped, sealed, in progress). Tap a row to open its clue, hints and buttons; tap again to close it.
- **Powers button:** a floating **Powers** button (with a count of powers still usable) opens one panel with every power the team holds, the standing reveal, and the freezes the team has cast. It floats above the blocking screens, so powers work while the team is waiting in a queue, being served, or frozen. Early Unlock offers the team's sealed clues there, Skip the Queue works while queued, Snatch and Freeze open their usual flows. Free Hints is still offered at the moment a hint is revealed.
- **Notifications:** pop-ups fade after about 8 seconds (about 24 s when they carry buttons) and are kept in the notification centre, the bell in each screen's header, with an unread count. Hovering or touching a pop-up holds it.

## Capacity

Sized for about 60 players, 20 volunteers and 10 admins at once on the Supabase Pro plan: roughly 90 live connections (Pro allows 500) and about 15 requests a second in steady state. The things that matter at that size, and what the app does about them:

- **Refresh storms:** every screen refetches when something relevant changes. Refetches are limited to one per 1.5 s per screen (3 s for the control room), and the database sends at most one ping per topic per transaction (`0016`).
- **Map pings:** at most one broadcast per 8 s however many people have the map open.
- **Slow requests** give up after 15 s and retry, so one dropped connection can't freeze a screen.
- **Compute:** Pro includes a small database. For the event days, raise it one step (Settings, Compute and Disk, "Small"). It is billed hourly, so it costs a few dollars for two days, and you can drop it afterwards.
- **Hosting:** serve the app from a static host (Vercel, Netlify), not from Supabase, so Supabase only carries API traffic.
- Do a dry run a few days before with a few real phones, a volunteer and an admin all active at once.

## Running the two days

1. **Event tab** → create "Day 1". Build the hunt (Hunt tab), add teams, volunteers, buy powers.
2. Before the event, **Make live**. Use **Reset** after a dry run to wipe play data but keep everything you configured.
3. Open a cluster from the **Control Room**. One cluster is live at a time.
4. After Day 1, **Export standings**, then create "Day 2" with **Copy hunt content from** Day 1. Add the new teams, make Day 2 live. Day 1 results stay stored.

## Game rules as built

- **Points** = initial points + ledger. Power purchases, hints, skips, awards, admin adjustments and snatches are all ledger rows, so every score is auditable (Points tab).
- **Locking:** a location can be sealed. It opens when all earlier locations in the cluster are completed or skipped, or when the team uses **Early Unlock** (if the location allows it), or by **skipping** the unfinished earlier locations. Each skip costs the event's skip penalty (default 40) and a skipped location can never be attempted again.
- **Hints:** a hint is plain **text** by default; **media** (an image, or a video or audio file link) and **location** (a Google Maps link) are the special types. Cost depends on the hint number (settings). The **Free Hints** power covers Hint 1 and 2 for the whole team.
- **Queue:** `heading → reached (queued) → serving → completed`. A team has one active quest at a time. Teams can leave while heading or queued. Admins can reorder the queue, remove teams, or mark a team reached.
- **Volunteers:** the siren plays for 5 seconds when a team heads to their location. **Notify overload** warns the teams heading or queued there. Serving a team reveals the mission to that team, and completing it awards points.
- **Standings:** each team may reveal its **own** place (for example "3rd of 8") a set number of times (default 2), only while cluster #1 is live. Other teams' names and scores are never shown. The Snatch power's two-second peek is the only moment a team sees everyone's score.
- **Snatch:** standings show for 2 seconds, then a points-free list of rivals in random order. Budget and per-team limit are in settings (100 / 50).
- **Freeze (admin):** blocks every player action and shows a blocking notice until the control room lifts it.
- **Freeze a Team (power):** a team holding the power picks a rival. The list shows which teams are in a challenge, because those are frozen only after they finish it. The frozen team's portal is blocked with a 10 minute countdown (editable in Event settings). A queued team drops to the end of the volunteer's and admin's queue and cannot be served, then returns to its original place when the freeze ends. The freezer sees the target's exact position on the Marauder's Map while the freeze is pending or running. Admins and the volunteer at the target's location are notified. The target is not warned while a freeze is still pending. Moving while frozen costs the usual freeze penalty. Freezes end lazily (no scheduler): any screen that reads state lifts expired freezes, and the control room does it on every refresh.
- **Skip the Queue (power, one use):** a team waiting in a challenge queue jumps to the front and is served right after the team currently being served. It is refused when the team is already first. If several teams use it they are served in the order they used it. The volunteer is notified, sees a gold "skipped the queue · serve next" badge, and cannot serve anyone else while such a team is waiting (a frozen team is ignored until its freeze ends). An admin reordering the queue clears the priority. The server enforces the single use.
- **Listed-only powers:** *Reveal 2 Death Eaters Tasks* and *Early Head Start (10 minutes)* are catalogue powers. They are priced and assigned like any other and show in a team's Powers list marked "Honoured in person by the organisers", but nothing in the app acts on them. After honouring one, tick it off with **Mark used** on the Powers tab.
- **Final clue:** the last clue of every cluster is never offered the "skip earlier clues" option. The app hides it and the server refuses it. Early Unlock still works on it if the clue allows it.
- **Powers:** Early Unlock, Free Hints, Snatch Points, Freeze a Team and Skip the Queue act in the app. Reveal 2 Death Eaters Tasks and Early Head Start are listed only. Standings reveal and the Marauder's Map are open to every team and are not powers.
- **Notifications:** every notification plays a 4.5 second tone matched to its mood (info, happy, warning). Browsers only allow sound after a tap, so a banner prompts for it.

## Location checks

Give each location coordinates and a radius on the Hunt tab (paste "lat, lng" or a long Google Maps link, or stand there and tap **Use my location**). Locations without coordinates accept a tap.

- **Arrival:** "We have reached" sends the phone's GPS reading. The team counts as reached when enough members (default 1) are inside the radius, allowing for GPS accuracy up to 100 m. If the tapping phone can't prove it, a 25 second check stays open and teammates' open apps answer with their own positions. If nobody qualifies, the team gets **Take help from admin** and the control room can Mark reached.
- **Freeze:** while frozen, open apps report their position every 12 seconds. Drifting past the allowed distance costs the freeze penalty, at most once per cooldown.
- Needs HTTPS (Vercel, Netlify, or similar) and location permission. It only works while the app is open in the foreground. Test on real phones outdoors first. Indoor GPS can drift by 50 m or more, so use generous radii there or switch the check off per event.

## The look

One shared visual language across the player, volunteer, admin, auction and map screens: a candlelit night sky with twinkling stars and drifting embers (`Atmosphere`), gold-leaf lettering, filigree-cornered frames and jewelled dividers, arched candlelit sign-in doorways, clues and missions on parchment scrolls, and rune rings around power medallions. Everything animates only when the browser allows it: the embers pause on hidden tabs and all motion is off for visitors who prefer reduced motion. Preview screens without a backend in dev: `/look-demo?view=login` or `?view=clues`, `/map-demo`. Add `&still` to jump animations to their end state for screenshots.

## Powers and the auction

**Powers tab** is deliberately plain. It lists the powers of the event (name, description, usual price and uses, one line each), lets you assign a power to a team for a number of points (**Assign a power**: power, team, points), and lists who holds what, with **Remove & refund** and, for the listed-only powers, **Mark used**. Assigning deducts the points straight away.

**Auction tab** is the show itself: put the control room on the projector. It has no separate projector page. While nothing is assigned it shows the veiled market and a **Begin auction** button. Each power then takes centre stage in the manner of the Doomsday stone reveal (a faceted gem in the power's own colour, its glowing name and its description), with the desk beside it: pick the team that bought it, set the points (they start at the power's usual price, with a warning if the team cannot cover it) and press **Sold to <team> for <X> points**, which deducts the points and adds "Sold to <team> for <X> points" to the stage with a flash and expanding rings. If nobody bought it, press **No team bought**. Either way the stage waits until you press **Unveil next power**, so you control the pace; the last one says **Finish the auction**. **Previous power** steps back and **End auction** stops early; sales already made are kept. At the end the stage lists every power with its buyer and price, or "Unclaimed". Each power has one buyer in the auction; corrections, or running it again, go through **Remove & refund** on the Powers tab. The page scales its text with the screen so it reads from the back of a room.

## Death Eaters

Each team has one Death Eater (a planted player). On the **Death Eaters** tab the control room lists the **tasks** and ties each one to a location, and enters the **Death Eater of every team** (leave a name empty to remove it). When a volunteer marks a stage completed at a location that has a Death Eater task, the completion box shows the task and the team's Death Eater and asks **Did the Death Eater sabotage this team?** It must be answered before the points can be awarded: **Yes** records every task tied to that location as done by that team's Death Eater (once per team and task) and sends the control room a notification; **No** records nothing. Locations without a task do not ask. The tab shows each task with where it happens and which teams' Death Eaters have done it, and, per Death Eater, the tasks completed with the location, time and the volunteer who reported it. A team with no Death Eater entered still has its sabotages recorded, shown as "No Death Eater entered". Resetting an event clears the sabotages and keeps tasks and Death Eaters; cloning an event copies the tasks and their locations (teams, and so Death Eaters, are not copied). Needs migration `0019`.

## Tracking, togetherness and team status

**Tracking switch.** The Control Room and Roster tabs have a **Stop tracking / Start tracking** button (also **Tracking** in Event settings). Off, no phone reports a position or pings the server, the Marauder's Map stops collecting positions, movement while frozen is no longer penalised, and every check below pauses. It is the relief valve if the server is struggling. Arrival checks (the "We have reached" button) are not tracking and keep working.

**Pings.** With tracking on, each open player app pings once a minute (and when it comes back to the foreground), carrying its position when location is allowed. That is one small write per phone per minute (about 1 per second for 60 players).

**Cannot reach a member.** The Roster tab shows each member as Online, Cannot be reached (silent for `Flag a silent member after` seconds, default 180), Not tracked (excused) or Tracking off. Nothing is shown to players automatically. When you want to nudge a team, press **Push notification** on that team (or **Push reminder to teams with unreachable members** at the top): a pop-up appears on that team's screens saying "Ask your team to please log back in to the application, else your team might get blocked", with a bell, listing any teammate who cannot be tracked next to a **Has a problem** button. That button offers the reasons (phone battery died, internet exhausted for the day, phone lost or broken, medical or emergency, other); choosing one stops tracking that person and leaves them out of togetherness checks, and **Track again** on the Roster tab undoes it. The pop-up shows once per push, and not at all for a push older than 30 minutes. A team is never put on hold automatically: only you do that, from the Roster tab. Phones in a pocket with the screen off stop pinging, which looks the same as a dead phone, so raise `Flag a silent member after` if teams will lock their screens.

**Togetherness.** Every `Check every` seconds (default 600, 0 = only on request) the system asks every phone of a team for a fresh fix; 20 seconds later it groups the members who answered, treating anyone within `Together within` metres (default 100) of a teammate as together (so a chain counts). One group means together. Several groups mean the team is split: the control room gets a notification (repeated at most every 10 minutes while it lasts) and the Roster shows who is with whom. Members who did not answer are listed as "No answer"; excused members are left out. Every teammate sees the outcome ("Your whole team is together: A, B, C" or the groups) for 30 seconds. The control room can run a check on demand per team or for every team on the Roster tab. While a check runs, a figure peeps out from behind a curtain at the top right of the player screen, and goes back behind it afterwards.

**Roster tab.** Every team with everyone who has joined (name, number, status and when they were last heard from), whether the team is together, and whether it may play. **Put on hold** needs a reason, which the team sees on a screen that blocks everything, powers included; **Activate** reopens it. **Hold all teams** and **Start the hunt (activate all)** do it for every team at once, so you can verify who has logged in before the hunt starts. New teams start active.

**Announce tab.** One message to everyone: a pop-up (kept a little longer than usual) on every team's screen and every volunteer's screen, kept in their notifications, with a history of what was sent. Volunteers get a soft two-note bell, which also replaces the old siren for "a team is on its way".

Needs migrations `0020`, `0021` and `0022`.

## The Marauder's Map

An ink-drawn, label-free map of the hunt area (currently Mahadevpura, Bengaluru) on aged parchment, open to everyone from the **Map** button (players, volunteers) or the **Map** tab (control room, with full screen for a venue display). It shows one thing only: the footsteps of the teams, with each team's name beside its newest prints. No locations, volunteers or place names are ever drawn or sent.

- **Ceremony:** the oath is written, then the ink spreads outward from the centre. Tap to skip. Closing writes "Mischief managed." and fades the ink. Reopening within a minute skips the ceremony.
- **On demand:** positions are only collected while somebody has a map open. Each map refresh (every 10 s) pings the phones, and every open player app then reports its position every 10 s for the next 25 s. Nobody watching means nobody is tracked. The first footprints can take a few seconds to appear.
- **Who sees what:** players see rival teams offset by 60 to 120 m (their own team is exact, in red-brown ink); volunteers see exact team positions; admins see every member. Teams that stop reporting stay at their last spot, faded.
- **The drawing:** streets, buildings, gardens and water come from our own label-free tiles in `public/city/`, one set for the whole of Bengaluru (`index.json` plus `{z}/{x}/{y}.json`). There are no tile servers at runtime and the files carry geometry only, so there is nothing to label. Three levels keep it light: the whole-city view loads a few coarse tiles, and zooming in loads only the detailed tiles on screen (a few hundred KB).
- **Downloading the city:** run `python3 scripts/build-city-tiles.py` once on a machine with internet access. It pulls OpenFreeMap vector tiles (OpenStreetMap data, no key) for the box in `CITY_BOUNDS` (`src/lib/mapConfig.ts`) and writes `public/city/`, about 300 detailed tiles and tens of MB for the whole city. It resumes if interrupted; `--bbox S,W,N,E` fetches just one area and `--inspect 14/x/y` shows what a source tile contains. The repo ships with the four ready-made areas (Mahadevpura, MG Road & Ashok Nagar, Church Street, Sobha Dream Acres) plus a margin around each, about 13 MB. They were fetched with `python3 scripts/build-city-tiles.py --bbox 12.955,77.66,13.023,77.733 --bbox 12.945,77.575,13.003,77.641 --bbox 12.954,77.585,12.996,77.629 --bbox 12.91,77.70,12.967,77.767`. The picker offers them as one-tap choices (`AREA_PRESETS` in `src/lib/mapConfig.ts`); a searched place outside them needs the full download first. Map data is © OpenStreetMap contributors (ODbL).
- **Hunt area:** on the control room's Marauder's Map tab, **Choose area**, search for a place (OpenStreetMap's Nominatim, from the admin's browser) or pan and zoom to the ground the hunt covers and press **Use this view**. Every player, volunteer and admin map then opens on it and cannot wander far from it. **Show the whole city** clears the area, and with none chosen the map shows all of Bengaluru. The choice is stored per event (`events.settings.map_area`) and copied when an event is cloned. Needs migration `0018`.
- **Screen stays awake** while the player app is open, so GPS keeps working. Locked phones still go stale.
- Preview with fake teams: `npm run dev`, then open `/map-demo` (add `?skip` to skip the ceremony). Screenshots are in `docs/`.

## Known gaps

- WhatsApp group links cannot prefill a message, so the draft is copied to the clipboard and the group opens.
- Notifications and sounds work while the page is open. They do not wake a locked phone (that needs web push and an installed PWA).
- Partyvorous branding is a text wordmark in `Brand` (`src/components/ui.tsx`). Swap in the logo image there.
