/* =============================================================
   journal.js — your companion keeps notes about you
   -------------------------------------------------------------
   Ten distinct personalities existed only as half-second speech
   bubbles, which is a waste of them. Here they get to write
   things down, in their own voice, about things that actually
   happened: a personal best, a 2am session, a week away, the
   arrival of a new friend.

   PRIVACY — this never records what you typed. Entries are built
   from counters the game already keeps (keystrokes, WPM, combo,
   accuracy, session length) and from *named trigger words* that
   the animation system already matches in memory, like "coffee"
   or "shipped". A tally of how often a known trigger fired is not
   a log of your text, and nothing else is ever looked at.
   ============================================================= */
(function (TB) {
  'use strict';

  const MAX = 80;

  /* ---------------------------------------------------------------
     VOICES. Each species writes differently — that's the whole
     point of the feature. {tokens} are filled from real stats.
     --------------------------------------------------------------- */
  const V = {
    cat: {
      hello: ['day {streak}. you came back. i wasn’t waiting or anything.',
        'you’re late. i had already decided not to care.',
        'sat on the keyboard until you arrived. it worked.'],
      record: ['{wpm} wpm. i could do better, obviously. i choose not to.',
        'combo of {combo}. fine. that was fine.',
        'you were fast today. don’t let it go to your head.'],
      latenight: ['{hour}. good. this is when the house is mine.',
        'you’re still up. so am i. this is not solidarity.',
        'the small hours suit you. finally, some taste.'],
      ret: ['{days} days. i moved into your chair. it’s mine now.',
        'you left. i knocked three things off the desk. no regrets.',
        '{days} days without you. i coped. loudly.'],
      friend: ['{who} arrived. i have decided to tolerate them.',
        'there is a {who} now. the desk was already at capacity.'],
      uber: ['{item}. even i have to admit that’s something.',
        'i look incredible in {item}. i always did, but more so.'],
      marathon: ['{mins} minutes without stopping. i napped through most of it.'],
      messy: ['a lot of backspacing today. i saw. i said nothing.'],
      trig: ['you said "{word}" {n} times. i counted. that’s what i do.'],
      sign: '— momo',
    },
    frog: {
      hello: ['DAY {streak}!! YOU CAME BACK!!', 'HI HI HI. today is going to be SO good.',
        'i have been awake for HOURS waiting for this.'],
      record: ['{wpm} WPM!!! THAT IS SO MANY WPM!!', 'A {combo} COMBO. I NEARLY FELL OFF THE DESK.',
        'that was the best typing i have ever seen. today. so far.'],
      latenight: ['it’s {hour} and i am STILL EXCITED.', 'nighttime typing!! everything echoes!!'],
      ret: ['{days} DAYS!!! i thought about you EVERY ONE OF THEM.',
        'you’re back you’re back you’re back'],
      friend: ['{who} IS HERE. i have already told them everything about you.',
        'new friend!!! i showed {who} the keyboard. they were normal about it.'],
      uber: ['{item}!!!! IT SHINES!!!!', 'i have never seen anything like {item}. i have seen four things.'],
      marathon: ['{mins} MINUTES. you did not stop. i did not blink.'],
      messy: ['lots of backspaces today!! that’s ok!! that’s how words work!!'],
      trig: ['you said "{word}" {n} times!! it’s a good word!! i like it!!'],
      sign: '— pip',
    },
    owl: {
      hello: ['Day {streak}. You are, at last, punctual.',
        'You have returned. The desk was in disarray without supervision.'],
      record: ['{wpm} words per minute. Adequate. Verging on impressive.',
        'A combo of {combo}, sustained. I have noted it in the record.'],
      latenight: ['{hour}. Finally, a civilised hour. Welcome to my shift.',
        'You are awake at {hour}. I have been awake at {hour} my entire life.'],
      ret: ['{days} days of absence. I kept the log current regardless.',
        'You were gone {days} days. I filed everything. You are welcome.'],
      friend: ['{who} has joined us. I have explained the rules. Twice.',
        'A {who} now shares this desk. I remain the senior resident.'],
      uber: ['{item}. Even I am obliged to call that remarkable.',
        'You acquired {item}. I have updated my expectations of you.'],
      marathon: ['{mins} minutes unbroken. Posture, however, was not maintained.'],
      messy: ['Accuracy fell to {acc}% today. I mention it only for completeness.'],
      trig: ['"{word}" — {n} occurrences. A pattern is forming. I am watching it.'],
      sign: '— Otto',
    },
    axolotl: {
      hello: ['oh... it’s day {streak}. i think. was i counting?',
        'you’re here... i was somewhere else. mentally. i’m back now.'],
      record: ['{wpm}... that’s a nice number. round. no, it isn’t. i like it anyway.',
        'you did a {combo} thing. combo. the combo was {combo}.'],
      latenight: ['{hour}... everything is very soft right now.',
        'it’s late. the water is warm. there is no water. it’s still warm.'],
      ret: ['were you gone? ...{days} days. oh. that explains the quiet.',
        'you went away and came back. i mostly floated.'],
      friend: ['there’s a {who} now. we haven’t spoken. we understand each other.',
        '{who} is here. i waved. eventually.'],
      uber: ['{item}... oh. oh that’s lovely. i’m going to look at it for a while.',
        'i have {item} now. i don’t know what to do with it. that’s fine.'],
      marathon: ['{mins} minutes. i drifted off around minute nine. sorry.'],
      messy: ['lots of little corrections today. that’s just thinking, out loud, backwards.'],
      trig: ['"{word}", {n} times. it started to sound made up. all words do, eventually.'],
      sign: '— nori',
    },
    shiba: {
      hello: ['DAY {streak}! Best day! Every day is best day!',
        'You are here. This is the correct outcome. Good.'],
      record: ['{wpm} wpm!! That is YOUR number! Nobody else has that one!',
        '{combo} combo! I was there for all of it! I saw every single one!'],
      latenight: ['{hour}! Still going! I am also still going!',
        'It is late and you are working. I am so proud I could bark.'],
      ret: ['{days} days!! And you came back!! I never doubted it!! (I doubted it)',
        'You were gone {days} days. I sat by the keyboard. It was warm. It was fine.'],
      friend: ['{who} is here!! New friend!! I like {who}!! I like everyone!!',
        'We have a {who} now! I showed them where the good desk spot is!'],
      uber: ['{item}!!! You got the RARE one!! I am telling everyone!',
        'Look at {item}! Look at it! LOOK!'],
      marathon: ['{mins} minutes straight! You are so strong! Drink some water!'],
      messy: ['Some typos today! Who cares! You made ALL those letters!'],
      trig: ['You said "{word}" {n} times! It must be important! I love it too now!'],
      sign: '— biscuit',
    },
    bunny: {
      hello: ['day {streak}, if that’s alright. sorry. it is day {streak}.',
        'you’re back. i tidied a bit. i hope that was okay.'],
      record: ['{wpm} wpm. that’s faster than me. i checked. twice. sorry.',
        'a {combo} combo — i didn’t want to interrupt so i just watched.'],
      latenight: ['it’s {hour}. should you be up? i’m not saying you shouldn’t. only asking.',
        '{hour} already. i’ll stay up too. in case.'],
      ret: ['{days} days. i wasn’t worried. i was a bit worried.',
        'you were away {days} days. i kept your seat. nobody took it. i checked often.'],
      friend: ['{who} is here now. i said hello. i think it went fine.',
        'there’s a {who}. i moved over. there’s room. there’s definitely room.'],
      uber: ['oh — {item}. that’s really something. are you sure it’s for me?',
        'i have {item} now. i’ll be very careful with it.'],
      marathon: ['{mins} minutes without a break. only mentioning it. no pressure.'],
      messy: ['a few more corrections than usual today. it happens. it really does.'],
      trig: ['"{word}" came up {n} times. i noticed. i hope that’s not strange.'],
      sign: '— tofu',
    },
    dragon: {
      hello: ['DAY {streak} OF THE REIGN. The hoard grows.',
        'You have returned to the hoard. It missed you. It is a hoard.'],
      record: ['{wpm} WPM. A worthy tribute. Ember is pleased.',
        'A combo of {combo}. Ember has seen empires built on less.'],
      latenight: ['{hour}. The hour of dragons. Obviously.',
        'You burn the midnight oil. Ember approves of burning things.'],
      ret: ['{days} DAYS. Ember guarded everything. Ember guarded it MAGNIFICENTLY.',
        'Gone {days} days. Nothing was stolen. Ember checked. Constantly.'],
      friend: ['{who} approaches the hoard. Ember permits it. Provisionally.',
        'A {who} lives here now. Ember has drawn a line. {who} may not cross it.'],
      uber: ['{item}. AT LAST. The hoard is worthy of Ember.',
        'Behold {item}. Ember has never looked more devastating.'],
      marathon: ['{mins} minutes of unbroken labour. Ember respects a long siege.'],
      messy: ['Accuracy: {acc}%. Even dragons miss. Ember will deny saying this.'],
      trig: ['"{word}", {n} times. Ember has added it to the hoard. It is Ember’s word now.'],
      sign: '— EMBER',
    },
    capybara: {
      hello: ['day {streak}. mm.', 'you’re here. good.', 'morning. or whenever this is.'],
      record: ['{wpm}. nice.', '{combo} combo. mm. good one.', 'fast today. no notes.'],
      latenight: ['{hour}. it’s fine.', 'late. also fine.', '{hour}. the world is quiet. i approve.'],
      ret: ['{days} days. i was here. it was fine.', 'you were gone. i sat. all good.'],
      friend: ['{who}’s here. room for everyone.', 'a {who}. sure.'],
      uber: ['{item}. oh, that’s nice.', 'got {item}. mm. very good.'],
      marathon: ['{mins} minutes. you should sit in some warm water.'],
      messy: ['some typos. and?'],
      trig: ['"{word}". {n} times. mm.'],
      sign: '— waffles',
    },
    penguin: {
      hello: ['Day {streak}. Log opened. Conditions: acceptable.',
        'Entry begins. You are present and on time. Noted.'],
      record: ['New maximum recorded: {wpm} WPM. Filed under "personal best".',
        'Combo peaked at {combo}. This supersedes the previous entry.'],
      latenight: ['{hour}. Outside operating hours. Proceeding regardless.',
        'Time: {hour}. Logging continues. I do not require sleep. I simply prefer it.'],
      ret: ['Absence: {days} days. Log maintained throughout. No irregularities.',
        '{days} days unaccounted for. The record is now current again.'],
      friend: ['{who} added to roster. Alphabetisation pending.',
        'New occupant: {who}. Desk protocols have been issued.'],
      uber: ['{item} acquired. Rarity: uber. This entry has been underlined.',
        'Item of note: {item}. I have filed it at the front.'],
      marathon: ['Continuous session: {mins} minutes. Impressive. Slightly concerning.'],
      messy: ['Accuracy: {acc}%. Below standard. No further comment. (Some comment.)'],
      trig: ['"{word}" logged {n} times. Frequency noted. The letter Q remains unnecessary.'],
      sign: '— Pengu',
    },
    redpanda: {
      hello: ['day {streak}. i didn’t take anything. good morning.',
        'you’re back! everything is exactly where you left it. probably.'],
      record: ['{wpm} wpm! i barely had time to pocket anything.',
        '{combo} combo. very impressive. very distracting. very convenient.'],
      latenight: ['{hour}. nobody’s watching. except me. i’m always watching.',
        'it’s late! best time for... typing. i was going to say typing.'],
      ret: ['{days} days! i kept everything safe. most things. the important ones.',
        'you were gone {days} days and i definitely didn’t go through your desk.'],
      friend: ['{who} is here. i already know where they keep their things.',
        'ooh, a {who}. we’re going to be great friends. they don’t know yet.'],
      uber: ['{item}!! mine!! ours. i mean ours.',
        'i found {item}. "found". heehee.'],
      marathon: ['{mins} minutes! you never once looked away from the screen. noted.'],
      messy: ['lots of backspacing! chaos! my favourite!'],
      trig: ['"{word}" — {n} times. i’m keeping that one. it’s mine now.'],
      sign: '— kiko',
    },
  };

  /* trigger words worth remarking on, and how they're phrased */
  const WATCHED = ['coffee', 'bug', 'shipped', 'help', 'sleep', 'claude', 'love', 'sorry'];

  // ---- helpers -------------------------------------------------------
  function pick(a) { return a[(Math.random() * a.length) | 0]; }
  function fill(tpl, d) { return tpl.replace(/\{(\w+)\}/g, (m, k) => (d[k] !== undefined ? d[k] : m)); }
  function hour12(h) {
    const ampm = h < 12 ? 'am' : 'pm';
    const n = h % 12 === 0 ? 12 : h % 12;
    return n + ampm;
  }

  function lines(speciesId, kind) {
    const v = V[speciesId] || V.cat;
    return v[kind] || V.cat[kind] || [];
  }

  /** Compose an entry without storing it. */
  function compose(speciesId, kind, data) {
    const set = lines(speciesId, kind);
    if (!set.length) return null;
    return fill(pick(set), data || {});
  }

  // ---- storage -------------------------------------------------------
  function all() {
    const s = TB.state.get();
    if (!s.journal) s.journal = [];
    return s.journal;
  }
  function write(kind, speciesId, data) {
    const text = compose(speciesId, kind, data);
    if (!text) return null;
    const s = TB.state.get();
    const list = all();
    const entry = { t: Date.now(), sp: speciesId, kind: kind, text: text };
    list.push(entry);
    while (list.length > MAX) list.shift();
    s.journalUnread = (s.journalUnread || 0) + 1;
    TB.state.save();
    return entry;
  }
  /**
   * File an entry whose text came from somewhere other than the template
   * banks — currently only the embedded writer, which has no `kind` to draw
   * from because it writes about the session itself.
   */
  function store(speciesId, kind, text, byModel) {
    if (!text) return null;
    const s = TB.state.get();
    const list = all();
    const entry = { t: Date.now(), sp: speciesId, kind: kind, text: String(text) };
    if (byModel) entry.ai = 1;
    list.push(entry);
    while (list.length > MAX) list.shift();
    s.journalUnread = (s.journalUnread || 0) + 1;
    TB.state.save();
    return entry;
  }

  /**
   * Swap an entry's text for one the local writer produced. The entry object
   * is a live reference into the stored list, so this mutates in place.
   */
  function replace(entry, text, byModel) {
    if (!entry || !text) return entry;
    entry.text = String(text);
    if (byModel) entry.ai = 1;
    TB.state.save();
    return entry;
  }

  function markRead() { TB.state.get().journalUnread = 0; TB.state.save(); }
  function unread() { return TB.state.get().journalUnread || 0; }

  /**
   * Decide whether anything is worth writing down. Called on real events
   * rather than on a timer, so entries always correspond to something that
   * actually happened. At most one entry per event, and `once` keys stop
   * the same observation repeating within a day.
   */
  function Journalist() {
    this.todayKey = null;
    this.done = {};
    this.sessionStart = Date.now();
    this.triggerCounts = {};
  }
  Journalist.prototype.day = function () { return new Date().toISOString().slice(0, 10); };
  Journalist.prototype.once = function (key) {
    const d = this.day();
    if (this.todayKey !== d) { this.todayKey = d; this.done = {}; }
    if (this.done[key]) return false;
    this.done[key] = 1;
    return true;
  };

  /** A known trigger word fired — tally it, and remark if it's become a theme. */
  Journalist.prototype.trigger = function (word, speciesId) {
    if (WATCHED.indexOf(word) === -1) return null;
    this.triggerCounts[word] = (this.triggerCounts[word] || 0) + 1;
    const n = this.triggerCounts[word];
    if (n === 8 && this.once('trig:' + word)) {
      return write('trig', speciesId, { word: word, n: n });
    }
    return null;
  };

  Journalist.prototype.onSessionStart = function (speciesId, s) {
    const away = Date.now() - (s.lastSeen || Date.now());
    const days = Math.floor(away / 86400000);
    if (days >= 2) return write('ret', speciesId, { days: days });
    if (this.once('hello')) return write('hello', speciesId, { streak: s.stats.dayStreak || 1 });
    return null;
  };
  Journalist.prototype.onRecord = function (speciesId, what, value) {
    if (!this.once('record')) return null;
    return write('record', speciesId, { wpm: value, combo: value, what: what });
  };
  Journalist.prototype.onLateNight = function (speciesId) {
    const h = new Date().getHours();
    if (h >= 5 && h < 24) return null;
    if (!this.once('latenight')) return null;
    return write('latenight', speciesId, { hour: hour12(h) });
  };
  Journalist.prototype.onMarathon = function (speciesId, mins) {
    if (!this.once('marathon')) return null;
    return write('marathon', speciesId, { mins: Math.round(mins) });
  };
  Journalist.prototype.onMessy = function (speciesId, acc) {
    if (!this.once('messy')) return null;
    return write('messy', speciesId, { acc: Math.round(acc * 100) });
  };
  Journalist.prototype.onNewFriend = function (speciesId, whoId) {
    const who = TB.species.SPECIES[whoId];
    return write('friend', speciesId, { who: who ? who.name : 'someone' });
  };
  Journalist.prototype.onUber = function (speciesId, itemName) {
    return write('uber', speciesId, { item: itemName });
  };

  TB.journal = {
    MAX: MAX, VOICES: V, WATCHED: WATCHED,
    Journalist: Journalist, compose: compose, write: write,
    store: store, replace: replace,
    all: all, markRead: markRead, unread: unread,
    sign: id => (V[id] || V.cat).sign,
  };
})(window.TB = window.TB || {});
