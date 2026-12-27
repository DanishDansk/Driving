# Mini Golf, update 6: long holes

You said the game was getting boring because almost every hole was a par 3. So every course now has **three long holes: a par 4, a par 5 and a par 6**, 17 to 33 metres long with two to four bends. That is 63 new holes. The game now has 21 courses and 252 holes. I also made the ball behave more like a real one and made long holes sharper and slow phones smoother.

## What's in this zip

```
README.md      this guide
1-supabase/    supabase.sql   -> only for a first-time setup (no change since update 2). Never upload it to GitHub.
2-github/      the game       -> upload what's INSIDE this folder to your GitHub repository
extras/        threat model, tests, sound sources, screenshots -> upload nowhere
```

## What's new

- **Long holes on every course.** Before this update the longest hole was 13 m and 178 of 189 holes were par 2 or 3. Each course now adds a par 4 of about 17 m, a par 5 of about 24 m and a par 6 of about 32 m. A full-power putt rolls 11.6 m, so a par 6 needs at least three good putts just to get there. Each long hole strings together the pieces of its own course: streams and bridges in Parkland, rivers of lava in Volcano, gaps between roofs in the city, rocking decks in Pirate Cove, the toy train in the Toy Room, a road with no rails in the Sky Islands, and so on.
- **A course round is now 12 holes.** The long ones come after every third hole: holes 4, 8 and 12 are the par 4, the par 5 and the par 6. Course pars went from the low twenties to between 37 and 42.
- **Long 9.** A new button on the home screen, next to Random 9: nine long holes from all over, par 4, 5, 6, three times. About 220 m of putting.
- **Random 9 mixes them in.** Holes 3, 6 and 9 of a Random 9 are now long ones.
- **Custom has a "Hole length" choice**: Mixed, Short (the old game, no long holes) or Long.
- **The ball visibly rolls.** It now has dimples and a short red line printed on it, and they turn with the ball's real spin. You can see it skid for the first part of a putt and then start to roll, and see it stop turning when it stops.
- **Harder hits lose more bounce.** A ball that hits a board gently comes back with about 71% of its speed, and at 4.5 m/s with about 66%. Before, it was the same share at any speed, which let a very hard putt carom further than a real ball would.
- **Sharper long holes.** A long hole covers two to four times the ground of a short one, so with the old rule the longest would have been painted at 0.9 pixels per centimetre and looked soft when you zoom in. Long holes are painted at 1.15 pixels per centimetre or more on phones and 1.35 or more on bigger screens.
- **Slow phones get smoother.** If the game stays under about 33 frames a second for three seconds while you play, it draws fewer pixels (2x, then 1.5x, then 1x) and keeps going. It never happens on a phone that keeps up.
- **Rooms** work with the 12-hole rounds, and a friend with the old copy of the game gets the "Your game needs an update" card as before.

The new holes, course by course (par 4, par 5, par 6):

| Course | Long holes |
|---|---|
| Parkland | Mill Lane, Three Bridges, The Grand Tour |
| Seaside Links | Long Shore, Dune Road, The Old Course |
| Red Canyon | Dry Gulch, Switchback, Rim to Rim |
| Alpine Lakes | High Pasture, Windmill Valley, Three Lakes |
| Classic | The Long Elbow, Loop the Loop, The Marathon |
| Bali Rice Terraces | Terrace Walk, Subak, Temple Road |
| Kyoto Garden | Garden Path, Moon Viewing, The Long Garden |
| Winter Village | Sleigh Road, Frozen Brook, Round the Village |
| Volcano | Lava Tube, The Caldera Road, To the Summit |
| Night City Rooftops | Skyline, Night Shift, Uptown Express |
| Haunted Manor | The Long Gallery, East Wing, Midnight Tour |
| Moon Base | Long Traverse, Supply Run, Lunar Marathon |
| Tropical Island | Coconut Walk, Lagoon Loop, Island Tour |
| Komodo Island | Dragon Trail, Pink Beach, The Long Patrol |
| Raja Ampat | Long Jetty, Island Hopper, Four Kings |
| Sky Islands | Sky Road, Cloud Nine, Stairway |
| Jungle Temple | Processional Way, Inner Courts, Heart of the Temple |
| Pirate Cove | The Long Deck, Boarding Party, Round the Fleet |
| Toy Room | Hallway Dash, Rainy Day, The Whole House |
| Autumn Forest | Long Ride, Over the Creek, The Old Forest Road |
| Coral Reef | The Long Swim, Current Lines, The Great Reef |

---

## Already have the game online? Update in 5 minutes

No Supabase step: the database already accepts the new holes. (If the SQL from 19 December never went through because of the "connection timeout", that is a separate thing: open the Supabase dashboard, click **Resume project** if it shows as paused, and run `1-supabase/supabase.sql` once. It's safe to run again. The game upload below doesn't depend on it.)

1. **Keep your keys.** On your computer, open the `2-github` folder, then `js`, and **delete `config.js`** there. Your copy on GitHub already holds your Supabase address and key, and this way it stays.
2. **GitHub.** Open your `minigolf` repository. Click **Add file**, then **Upload files**. Select everything inside `2-github` (Ctrl+A or Cmd+A) and drag it onto the box. Files with the same name are replaced.
3. Click **Commit changes**. Wait a minute, open the game and reload the page twice.

**Check it worked (2 minutes):** the home screen shows **12** under HOLES and a **Long 9** button between Random 9 and Endless. Tap **Long 9** and play the first hole: zoom in on the ball with the + button, putt, and watch the red line on the ball turn as it rolls. If you use rooms, start one on any course from the laptop and join from your phone: the lobby should say 12 holes.

---

## First time? Put the game online

### Part 1. GitHub Pages (about 10 minutes)

Use Chrome or Edge on a laptop for this part. They keep the folders when you drag them.

1. Go to **github.com** and sign in.
2. Click **+** at the top right, then **New repository**.
3. Repository name: `minigolf`. Choose **Public**. Leave "Add a README" unticked. Click **Create repository**.
4. On the empty repository page, click the link **uploading an existing file**.
5. On your computer, open the `2-github` folder from this zip. Select everything inside it and drag it onto the GitHub upload box. Wait until the list shows `audio`, `css`, `fonts`, `icons`, `js`, `index.html`, `manifest.webmanifest` and `sw.js` (149 files in all).
6. Scroll down and click **Commit changes**.
7. Click the **Settings** tab of the repository, then **Pages** in the left menu.
8. Under **Build and deployment**, set **Source** to **Deploy from a branch**. Set **Branch** to `main` and the folder to `/ (root)`. Click **Save**.
9. Wait one or two minutes and refresh the page. The address appears at the top, like `https://YOUR-NAME.github.io/minigolf/`. Open it on your phone and your laptop.

### Part 2. Rooms with Supabase (about 10 minutes)

You can use the same Supabase project as Werewolf Table. This script only adds its own schema called `mg` and functions whose names start with `mg_`, and it doesn't touch anything else.

1. Go to **supabase.com**, sign in and open your project.
   For a new one: **New project**, name `minigolf`, type a strong database password (you won't need it again), region **Southeast Asia (Singapore)**, then **Create new project** and wait about two minutes.
2. In the left menu, click **SQL Editor**, then **New query**.
3. Open `1-supabase/supabase.sql` in Notepad or TextEdit. Select all, copy, paste into the SQL Editor, and click **Run**. You should see "Success. No rows returned". Running it again later is safe.
4. In the left menu, click **Authentication**, then **Sign In / Providers**. Turn on **Allow anonymous sign-ins** and click **Save changes**.
5. Click **Connect** at the top of the project page (or **Project Settings**, then **API Keys**). Copy the **Project URL** (like `https://abcdefgh.supabase.co`) and the **publishable key** (starts with `sb_publishable_`). Never copy the secret key (`sb_secret_...`) or the `service_role` key.
6. On GitHub, open your `minigolf` repository, then `js`, then `config.js`. Click the pencil icon. Replace `https://YOUR-PROJECT.supabase.co` with your Project URL and `YOUR_PUBLISHABLE_KEY` with your publishable key. Keep the quote marks. Click **Commit changes**.
7. Wait a minute, then reload the game. Check rooms the way it says under "Check it worked" above.

---

## If something goes wrong

| What you see | What to do |
|---|---|
| "Rooms are not switched on yet" right after updating | `config.js` on GitHub was replaced by the blank one from the zip. Do Part 2, step 6 again. |
| "Rooms are switched off for safety" | `config.js` has a secret key. Put the publishable key there instead, then in Supabase replace that secret key under **Project Settings**, **API Keys**, because it was public. |
| A room on a new course shows the Parkland map in the lobby | Your Supabase script is older than update 2. Run `1-supabase/supabase.sql` once (Part 2, steps 2 and 3). The holes themselves are right either way. |
| "Cannot reach the game server" when starting a room | Check the Project URL in `config.js`, and that anonymous sign-ins are on (Part 2, step 4). |
| Rooms stopped working after a quiet week | Supabase pauses Free projects after about seven days without use. Open the dashboard, pick the project and click **Resume project**. |
| Courses still show 9 holes, or no Long 9 button | Reload twice. Phones sometimes hold the old page for a minute. |
| A friend sees "Your game needs an update" | Their phone still has the old page. They tap **Reload**, then **Back to room**. If the card comes back, wait a few minutes (GitHub can take up to 10 minutes to hand out new files) and reload again. |

---

## What I decided in this update

You said to go and improve anything, so these were my calls. Tell me any you want changed.

- **Long holes were added, nothing was taken away.** The 189 holes you have are unchanged and keep their numbers. If you want the old game, Custom, then Hole length, then Short gives the nine short holes.
- **Par on the long holes goes by length**, the way real golf does it: 4 for about 17 m, 5 for about 24 m, 6 for about 32 m. The simulated casual player then played every one, and I eased the ones it found brutal: bridges now cover most of the lane, Kyoto's gravel beds leave a grass path round them, the Sky Islands roads are wider and the wind there is weaker, and a few holes lost a hazard. On its last run (five or six games a hole) the test player averaged between 1.8 under and 1.7 over par depending on the hole. The easiest are Alpine Lakes and Bali, the hardest are the Sky Islands' Stairway and Parkland's Grand Tour. That spread is on purpose, but it is wider than on the short holes, where par follows the test player closely.
- **Par 6 is the top.** The room rules in the database allow pars from 2 to 6, so no par 7, and no database change.
- **Best scores start again.** Your best on each course was for nine holes. It can't be compared with a 12-hole round, so the game hides it and shows "None" until you finish a full round.
- **The bounce rule changes old holes a little.** A hard putt off a rail now comes back up to 10% slower. With that one rule switched off, all 189 old holes play exactly as before (I checked). I did not replay them all to see if any par should move, because the change is small at normal putting speeds.
- **The line on the ball is red**, about a third of the way round, like the alignment line on a real ball. It always starts pointing up the screen on a new hole.
- **Quality only goes down, never back up, until you reload.** If the game flipped between sharp and soft every few seconds it would be more annoying than either.
- **A signal drop in the middle of a long hole no longer hides the rest of that hole from your friends.** The room test caught this: the room numbers your putts on each hole, and a putt lost while you had no signal used up its number, so every later putt on that hole was refused. Short holes rarely had a "later putt", long ones do. Putts are now numbered when they are actually sent. This is a change in the game only, not in the database.
- **"To the hole" still shows the straight-line distance**, so on a hole with bends it reads shorter than the way you have to go. The hole's full length is on the card at the start.

Still true from before: Endless keeps making holes in the five original looks, with no long ones. The hole maker, link sharing and auto par come later, as agreed.

---

## What was tested

| What | Result |
|---|---|
| Every screen on five screen sizes (phone, small phone, sideways phone, tablet, laptop): everything from update 5, plus the new checks: 12-hole course rounds in the right order, every course has its par 4, 5 and 6, Random 9 has a long hole in places 3, 6 and 9, Long 9 starts and deals nine long holes, the Long 9 button fits, an old best score is hidden, a long hole is painted sharp enough, the ball's mark turns as it rolls, and slow frames lower the drawing quality while smooth frames never do | 109 of 109 on phone, small phone, tablet and laptop, 111 of 111 sideways |
| Physics audit, new: the ball against real numbers. Stimpmeter roll of 8 ft (got 243.6 cm of 244), skid ends at 5/7 of launch speed, skid length, a 3% slope uphill and downhill, a slope too steep to hold a ball, a soft and a hard bounce off a board, the fastest centre putt that still drops (got 1.65 m/s, the measured figure for a real hole is 1.63), a lip-out, real ball and hole sizes | 15 of 15 |
| Rooms: a laptop and a phone in Chrome against a stand-in for Supabase (real Postgres running the same script), on two long holes (Kyoto's par 4 and the Reef's par 6): lobby, ghost balls, a 14 second signal drop, reactions, pick-up, the not-seen marks, rematch and reload | 72 of 73 at first (the signal drop bug above), 73 of 73 after the fix. The older pair of holes again: 73 of 73 |
| With the new bounce rule switched off, the holes from before play exactly as before (3 putts each on 154 holes, 1 putt each on 82), and the hole pieces from updates 3, 4 and 5 still work with it on | 22 of 22, 16 of 16 and 13 of 13 |
| Resting balls on every tide, lava surge and wave hole stay dry | 11 of 11 |
| A Custom setup saved by an older update still loads with the newer courses ticked | 8 of 8 |
| Music and background measured playing in Chrome on all 21 courses, plus every hit and rolling sound (no sound was changed in this update) | 105 of 105 |
| The database script on real Postgres with Supabase's roles (the same file as updates 2 to 5), now also a 12-hole room with pars of 4, 5 and 6 | 126 of 126 |
| Pictures of all 63 new holes, the home screen, a long hole's start card and aim view, and close-ups of the ball before and after rolling | looked at each one |
| All 63 new holes played by the simulated casual player (twice, before and after easing) | used to ease the hard ones |

The screen checks ran before the room fix. That fix only touches how a room putt is numbered, and both room tests ran after it.

## What was NOT tested

- **Real phones in hand.** Everything ran in Chrome on a computer pretending to be a phone. Safari on an iPhone is untested, as before.
- **The quality drop on a really slow phone.** I tested the rule (slow frames in, lower quality out) but I have no slow phone, so I can't tell you it feels right. If the game looks soft on a phone that should manage, tell me and I'll make the rule less eager.
- **How the long holes feel to a person.** The test player is a program. It says the holes can be played in about par, but it can't say if 32 m of putting is fun. If they drag, the first thing I'd change is the par 6 length.
- **Pars of the 189 old holes with the new bounce.** Not replayed (see my decisions above).
- **Two friends on different versions.** If one has update 6 and one doesn't, a hard shot off a rail can stop in a slightly different place on each phone until both reload.
- **A real Supabase project**, and more than three devices in one room.
- **Listening by ear.** No sound changed, but nobody has told me yet how the music from updates 2 to 5 sounds.

## Coming next

Still on the list for later, as agreed: the hole maker (build and share your own holes), link sharing, auto par, and Endless with the new looks. If you like the long holes, Endless could get them too.
