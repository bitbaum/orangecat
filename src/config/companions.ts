/**
 * Bots (entity type `ai_assistant`) — copy SSOT.
 *
 * The kind's name is ENTITY_REGISTRY.ai_assistant.name ("Bot"); this file
 * holds the sentences around it. A bot has its own voice and a memory of the
 * person it talks to. Created privately, published by choice, clonable without its
 * memories. Every user-facing sentence about companions lives here so the
 * room, the profile, the wizard and the memory page cannot drift apart.
 */

import { ENTITY_REGISTRY } from '@/config/entity-registry';

const BOT = ENTITY_REGISTRY.ai_assistant;

/** Where a fleet chat is kept (fleet-chat.ts): this browser, nowhere else. */
const COMPANION_FLEET_SAVED = 'saved on this device only';

export const COMPANION_COPY = {
  /** The one honest line every room shows once: this is software. */
  disclosure: (name: string) => `${name} is an AI, not a person.`,

  /** The memory page's promise — true by construction (RLS + no owner route). */
  memoryPrivacy: (name: string) =>
    `Only you can see what ${name} remembers about you. Whoever made ${name} cannot.`,

  room: {
    remembers: (name: string) => `What ${name} remembers`,
    pastConversations: 'Past conversations',
    newConversation: 'New conversation',
    composerPlaceholder: (name: string) => `Say something to ${name}`,
    send: 'Send',
    thinking: (name: string) => `${name} is thinking`,
    emptyThread: 'Nothing yet. Say the first thing.',
    signInToTalk: (name: string) => `Sign in to talk to ${name}.`,
    notEnoughCredits: 'Not enough Cat Credits for this message.',
    topUp: 'Top up Cat Credits',
    sendFailed: 'That did not go through. Try again.',
    /** Under the server's own line: the day's free messages spent, or the
     *  shared pool unable to answer. */
    liftLimit: 'Use your own key',
  },

  memory: {
    title: (name: string) => `What ${name} remembers about you`,
    empty: (name: string) => `${name} does not remember anything about you yet.`,
    forgetOne: 'Forget',
    forgetAll: 'Forget everything',
    forgetAllConfirm: 'Yes, forget everything',
    forgetAllHint: 'Every memory goes. Conversations stay.',
    edit: 'Edit',
    save: 'Save',
    cancel: 'Cancel',
    add: 'Add',
    addLabel: (name: string) => `Tell ${name} something to remember`,
    addPlaceholder: 'For example: I am vegetarian',
    failed: 'That did not save. Try again.',
  },

  /** A bot's library: what passed through your chats with it. */
  library: {
    row: 'Library',
    title: (name: string) => `Your library with ${name}`,
    privacy: 'Photos, files and links from your chats with this bot. Only you see this.',
    empty: (name: string) =>
      `Nothing yet. A photo, a file or a link you send ${name}, or it sends you, shows up here.`,
    failed: 'The library could not be read. Try again.',
    fromYou: 'You',
    kinds: { photo: 'Photo', file: 'File', link: 'Link', picture: 'Picture from its browser' },
  },

  /** The talk home: companions, group chats and the fleet's bots as one list. */
  talk: {
    /** The list is Catbot (config/own-apps.ts): bots, people and groups. */
    title: 'Catbot',
    /** The list's heading, for a screen reader: the search and the faces say the rest. */
    listTitle: 'Chats',
    search: 'Search',
    /** The "+" itself. */
    newAny: 'New',
    newCompanion: `New ${BOT.name.toLowerCase()}`,
    newGroup: `New group of ${BOT.namePlural.toLowerCase()}`,
    /** People on the list: Messages' own conversations, shown beside the bots. */
    people: {
      newMessage: 'New message',
      sheetTitle: 'New message',
      to: 'To:',
      search: 'A name, or one of your bots',
      start: 'Start',
      starting: 'Opening\u2026',
      pickOne: 'Pick who to write to. More than one makes a group.',
      nobody: 'Nobody by that name.',
      failed: 'That did not open. Try again.',
      bot: BOT.name,
      unread: (n: number) => `${n} unread`,
      title: { self: 'Just you', more: '{names} and {n} more' },
    },
    /** The foot of the list: whose it is, and what the row opens. */
    owner: {
      menu: (name: string) => `${name}: settings and more`,
      settings: 'Settings',
      install: 'Install as an app',
      signOut: 'Sign out',
    },
    /** Under a name, when the companion has no description yet. */
    noJob: 'Tell it what it is for',
    noActivityYet: 'Say hello',
    empty: {
      title: 'Nobody here yet',
      body: 'The Cat, your own bots, the fleet\u2019s specialists and the people you write to, one list. Talk to any of them, or put a few in a group and set them on one thing together.',
    },
    fleetUnreachable: 'The fleet\u2019s bots are out of reach right now.',
    /**
     * Under every fleet chat. It used to end "nothing here is kept" while the
     * chat itself was saved in the browser (fleet-chat.ts), and the details
     * sheet printed both lines together. One true line, one line long from a
     * 360px phone up (measured in the page's own font).
     */
    fleetLine: (host: string) => `From ${host} \u00b7 ${COMPANION_FLEET_SAVED}`,
    /** The footnote's two halves, so the product's name can be its link. */
    fleetFrom: 'From',
    fleetSaved: COMPANION_FLEET_SAVED,
    groupLine: (n: number) => `${n} in this chat`,
    back: 'Back',
    details: 'Details',
    /** The one lane: the open bot's chats under its row, and its faces-only state. */
    lane: {
      chats: 'Chats',
      newChat: 'New chat',
      untitled: 'Untitled chat',
      working: 'Working\u2026',
      showAll: (n: number) => `Show all ${n} chats`,
      showFewer: 'Show fewer',
      collapse: 'Show faces only',
      expand: 'Show names and chats',
    },
    /** The header button that opens a spoken conversation with the bot. */
    talk: 'Talk',
    close: 'Close',
    create: {
      title: `New ${BOT.name.toLowerCase()}`,
      shelf: 'Ready to go',
      blank: 'Or start from a blank name',
      name: `Give your ${BOT.name.toLowerCase()} a name`,
      submit: 'Create',
      creating: 'Creating…',
      failed: 'That did not go through. Try again.',
      /** On a shelf row the person already has: what a tap does. */
      openYours: 'Open',
      /** The fleet's own specialists, offered before anyone builds a copy. */
      fleet: 'Specialists, ready now',
      fleetNote: 'No account needed. Each one is its own product, one tap away.',
    },
    /** The picture sheet: a disc, an upload, or one made from words. */
    picture: {
      tabs: { generated: 'Generated', upload: 'Upload', describe: 'Describe' },
      own: 'From its name',
      shuffle: 'Shuffle',
      variation: (n: number) => `Variation ${n}`,
      choose: 'Choose a picture',
      uploading: 'Uploading\u2026',
      uploadHint: (formats: string) => `${formats}. Shown in a rounded square, like every bot.`,
      describePlaceholder: 'A calm coach in a navy blazer, flat illustration, no text',
      describe: 'Make it',
      making: 'Making\u2026',
      describeHint: 'Made with your own AI key, like pictures in the Studio.',
      describeNoKey:
        'Pictures from words use your own AI key. Add one in Settings, or upload a picture.',
      failed: 'That did not work. Try again.',
      row: 'Change the picture',
      save: 'Use this picture',
      saving: 'Saving\u2026',
      saveFailed: 'That did not save. Try again.',
    },
    room: {
      title: 'New group chat',
      to: 'To:',
      searchBots: 'Search bots',
      next: 'Start',
      needTwo: 'Pick two to six.',
      /** Short enough for a phone: the group's name is in the header already. */
      placeholder: 'Message all, or @ a name',
      remove: 'Remove',
      addMember: 'Add member',
      nobodyToAdd: 'Everyone you can seat is already here.',
      working: (name: string) => `${name} is writing`,
      failedTurn: (name: string, why: string) => `${name} could not answer: ${why}`,
      notFound: 'This group chat is gone, or it is not yours.',
      rename: 'Rename',
      /** The group's own face: a shape and a colour, or its members' faces. */
      face: {
        row: 'Change the picture',
        save: 'Use this picture',
        saving: 'Saving…',
        reset: 'Use the members’ faces',
        failed: 'That did not save. Try again.',
      },
      leave: 'Delete group chat',
      leaveConfirm: 'Delete this group chat? The transcript goes with it.',
      members: 'In this chat',
      open: 'Open',
    },
    /** Under a thread in which the bot's own browser is open (BrowserWatch). */
    browser: {
      open: (name: string) => `${name}'s browser is open.`,
      where: 'It runs in Loki: there you see what it does and can click and type yourself.',
      watch: 'Watch it live',
    },
    attach: {
      only: 'Sent with an attachment',
      noPhotos: (name: string) =>
        `${name} reads a photo on its own site; here it takes text and PDFs.`,
    },
    fleet: {
      placeholder: (name: string) => `Ask ${name}`,
      open: (name: string) => `Open ${name}`,
      working: (name: string) => `${name} is thinking`,
    },
    cat: {
      job: 'money, pages and your account',
      preview: 'Say what you want done on OrangeCat',
    },
    /**
     * A live call with your own bot: the microphone stays open and you can
     * speak over the answer. It runs on the person's own xAI or OpenAI key.
     */
    live: {
      notePerMinute: (provider: string, cents: number) =>
        `On your own ${provider} key. ${provider} bills you about ${cents} cents a minute.`,
      noteByUse: (provider: string) =>
        `On your own ${provider} key. ${provider} bills you for what the call uses.`,
      theProvider: 'The provider',
      noKey: 'A live call runs on your own xAI or OpenAI key. Add one under Settings, AI.',
      keyRefused: (provider: string) =>
        `${provider} did not accept your key. Check it under Settings, AI.`,
      noFunds: (provider: string) =>
        `Your ${provider} account has no credit left for a call. Top it up there and try again.`,
      notYours: 'A live call works with your own bots.',
      failed: 'The call could not be started. Try again in a moment.',
      rowOn: 'Live calls: on',
      rowOff: 'Live calls: add your own key',
      rowOffHint:
        'With your own xAI or OpenAI key, Talk becomes a call: no button to press, and you can speak over the answer. Without one, Talk takes turns, as now.',
    },
    /** The owner's own rules for all their bots, and their time zone: a row in a bot's details. */
    rules: {
      row: 'Your rules for your bots',
      rowSet: 'Your rules for your bots · set',
      intro:
        'Write what your bots must never do, or must ask you about first. Every bot of yours reads them, and a step a bot would take on its own is checked against them: if a rule says no or ask, it waits for your tap.',
      label: 'Rules',
      placeholder:
        'For example: Never send a task to the orangecat project without asking me. Never open a page that is not about my own sites.',
      zone: 'Your time zone',
      zoneNone: 'Not set',
      save: 'Save',
      saved: 'Saved.',
      failed: 'That did not save. Try again.',
    },
    /** Which model a bot's answers come from: the row in its details. */
    model: {
      row: 'Model: automatic',
      rowChosen: (id: string) => `Model: ${id}`,
      loading: 'Reading the models your key can use…',
      pool: 'Answers come from the free shared pool, which picks the model itself. With your own key you choose.',
      addKey: 'Add a key',
      pick: (provider: string) => `Your ${provider} key answers. Choose the model:`,
      auto: (fallback: string) => (fallback === 'auto' ? 'Automatic' : `Automatic (${fallback})`),
    },
    /** A bot that writes first: one row per routine in its details. */
    routine: {
      row: 'Writes first, every day',
      set: (time: string) => `Writes first every day at ${time}`,
      setEvery: (hours: number) =>
        hours === 1 ? 'Writes first every hour' : `Writes first every ${hours} hours`,
      how: 'How often',
      daily: 'Once a day',
      every: (hours: number) => (hours === 1 ? 'Every hour' : `Every ${hours} hours`),
      title: 'Every day at',
      prompt: 'What it is asked',
      defaultPrompt: 'Good morning. What should I know or do today?',
      save: 'Save',
      remove: 'Stop',
      saving: 'Saving…',
      needsKey: 'Runs on your own key, which you have not added yet.',
      addKey: 'Add your key',
      skipped: 'The last run was skipped: it needs your own key.',
      lastFailed: 'The last run did not work. It tries again at its next time.',
      failed: 'That did not save. Try again.',
      /** The last row once a bot has a routine: one more, at its own time. */
      add: 'Add another routine',
    },
    /**
     * Above the message box of your own bot: what it can set in motion, one
     * tap each. A chip writes the start of the sentence into the box and the
     * person finishes it; one that needs nothing more is a whole question.
     * Each is shown only while its ability is switched on for that bot.
     */
    chips: {
      label: 'Suggestions',
      items: [
        {
          hand: 'walk_site',
          label: 'Check a site',
          draft: 'Check this site and tell me what is broken: ',
        },
        { hand: 'send_task_to_loki', label: 'Build something', draft: 'Send Loki this task: ' },
        {
          hand: 'project_status',
          label: 'My projects',
          draft: 'How are my projects and live sites doing?',
        },
        { hand: 'ask_loki', label: 'Ask Loki', draft: 'Ask Loki: ' },
        { hand: 'create_event', label: 'Make an event', draft: 'Make an event: ' },
      ],
    },
    /** The owner's switch per hand, in the bot's details. */
    abilities: {
      row: 'What it can do',
      rowOwn: (n: number) => `What it can do · ${n} on its own`,
      intro:
        'Ask me: it proposes, and nothing happens until you tap. On its own: it does it as you, in your Loki, in your own calendar and to-do list, or in an account you connected (those it only reads), and carries on with the result. Anything it makes on OrangeCat always asks.',
      off: 'Off',
      ask: 'Ask me',
      auto: 'On its own',
      needsPermission: 'Needs the permission you give your Cat first.',
      allow: 'Allow it',
      failed: 'That did not save. Try again.',
      /** What each hand does, in the owner's words. Every hand has one (a test asserts it). */
      labels: {
        create_event: 'Make an event',
        create_project: 'Make a project',
        create_product: 'Make a product',
        create_service: 'Make a service',
        create_wishlist: 'Make a wishlist',
        send_to_loki: 'Hand a page to Loki to build',
        ask_loki: 'Ask Loki a question',
        project_status: 'Check how your projects and live sites are doing',
        loki_sessions: 'Read your agent sessions in Loki',
        loki_run_status: 'Read where a Loki run is',
        send_task_to_loki: 'Start or task an agent session in Loki',
        file_loki_finding: 'File a finding in a Loki project',
        loki_finding_status: 'Read where a finding is',
        walk_site: 'Walk a live site and say what is wrong',
        use_browser: 'Use a browser of its own',
        use_connection: 'Use the connections you added',
        github_read: 'Read your GitHub: repositories, issues, pull requests, a file',
        gmail_read: 'Search and read your mail',
        calendar_read: 'Read your calendar',
        calendar_add: 'Put an entry in your calendar',
        calendar_remove: 'Take an entry out of your calendar',
        calendar_move: 'Move or change an entry in your calendar',
        tasks_read: 'Read your to-do list',
        create_task: 'Add a task to your to-do list',
        complete_task: 'Tick a task off',
        update_task: 'Change a task',
      } as Record<string, string>,
    },
    /** The "Do it?" card under a bot's answer, and what follows the tap. */
    hands: {
      done: 'Done.',
      failed: 'That did not go through.',
      open: 'Open',
      dismiss: 'Dismiss',
    },
    /** A bot's page: what its owner set, in one place. The headings of its parts. */
    page: {
      back: 'Chat',
      noJob: 'No job yet. Say in the chat what it should do for you.',
      job: 'Job',
      changeJob: 'Change the name and the job',
      may: 'What it may do',
      routines: 'When it writes first',
      files: 'Files',
      remembers: 'What it remembers',
      answers: 'How it answers',
      conversations: 'Conversations',
    },
    /** A private bot given to other people by an invite link: a part of a bot's page. */
    share: {
      title: 'Who can use it',
      onlyYou: 'Only you.',
      intro:
        'Make an invite link and send it to the people you choose. Whoever opens it gets this bot in their own list. They talk to it in chats of their own, which you cannot read, and they may make a copy of it. They cannot change it, and it never acts for you when they talk to it.',
      make: 'Make an invite link',
      link: 'Invite link',
      copy: 'Copy',
      copied: 'Copied',
      renew: 'Make a new link',
      renewConfirm: 'The link you sent stops working. The people who already have the bot keep it.',
      stop: 'Stop the link',
      stopped: 'The link is stopped: nobody new can take it.',
      people: (n: number) => (n === 1 ? '1 person has it' : `${n} people have it`),
      remove: 'Remove',
      removeConfirm: (who: string) => `Take this bot away from ${who}?`,
      keep: 'Keep',
      someone: 'Someone',
      failed: 'That did not work. Try again.',
      /** In the sheet of a bot that is not yours: one tap makes your own from it. */
      ownCopy: 'Make my own copy',
      ownCopyBusy: 'Making your copy…',
      ownCopyHint: 'Yours to change. Its job comes with it; memories and chats do not.',
      /** For the person who opened an invite link. */
      join: {
        title: (bot: string) => `Add ${bot}?`,
        from: (owner: string) => `A bot by ${owner}.`,
        what: 'It goes on your list. Your chats with it are yours: its owner cannot read them.',
        take: 'Add to my bots',
        no: 'Not now',
        gone: 'This invitation no longer works. Ask for a new link.',
        yours: 'This is your own bot.',
      },
      /** On a bot shared with you. */
      leave: 'Remove from my list',
      leaveConfirm: (bot: string) =>
        `Remove ${bot} from your list? You need a new invitation to get it back.`,
    },
    /** Servers a person adds themselves (MCP): a part of a bot's page. */
    connections: {
      title: 'Connections',
      intro:
        'Add a server that speaks MCP, and the Cat and your bots can use its tools. Every call asks you first, with what it will send. A tool that only reads can be set to "On its own": your bots then call it without asking, and the chat shows what they sent.',
      none: 'No connection yet.',
      add: 'Add a connection',
      name: 'Name',
      namePlaceholder: 'For example: Notes',
      url: 'Address',
      urlPlaceholder: 'https://example.com/mcp',
      token: 'Access token, if it needs one',
      tokenHint:
        'Kept sealed. It is never shown again, and it is sent only to this address. Leave it empty for a server you sign in at.',
      save: 'Connect',
      cancel: 'Cancel',
      remove: 'Remove',
      removeConfirm: (name: string) => `Remove ${name} and its access token?`,
      keep: 'Keep it',
      ask: 'Ask me',
      alone: 'On its own',
      /** A server that wants the person to sign in there instead of a pasted token. */
      signInNeeded: (host: string) =>
        `This server asks you to sign in. You go to ${host}, say yes there, and come back here.`,
      signIn: (host: string) => `Sign in at ${host}`,
      /** In the desktop app another site opens in the browser, which cannot come back into the app. */
      signInInBrowser:
        'This step needs your browser. Open Catbot there, add this connection, and it is in this app too.',
      signedIn: 'Connected. Its tools are on your bot\u2019s page.',
      signInDenied: 'Not connected: the sign-in was not completed.',
      signInFailed: 'Not connected: the sign-in did not work. Try again from your bot\u2019s page.',
      off: 'Off',
      reads: 'reads only',
      noTools: 'This server offers no tools.',
      toolsOf: (n: number) => (n === 1 ? '1 tool' : `${n} tools`),
      failed: 'That did not work. Try again.',
      theirWords: 'What a tool is for is written by whoever made the server, not by us.',
    },
    companion: {
      placeholder: (name: string) => `Ask ${name}`,
      working: (name: string) => `${name} is thinking`,
      profile: 'Profile',
      memory: (name: string) => `What ${name} remembers`,
      edit: 'Edit',
    },
    starters: {
      /** What a brand-new companion is told, and what it asks first. */
      firstQuestion: 'What should I help you with most?',
      firstOptions: [
        'Development & code',
        'Organisation & everyday life',
        'Writing & communication',
        'Research & planning',
        'Something else',
      ],
    },
  },

  actions: {
    talk: 'Talk',
    clone: 'Clone',
    cloning: 'Cloning…',
    cloneHint:
      'Makes your own private copy. Its definition comes with it; its memories of anyone do not.',
    privateBadge: 'Private',
    publicBadge: 'Public',
    clonedFrom: 'Cloned from',
  },
} as const;

/**
 * The definition a companion is born with when it is made in a minute (a name
 * and a face, no form). It asks what it is for, and what the person answers is
 * REMEMBERED (companion memory, per person), so the job is said once, in chat,
 * never typed into a field. The creator can still write a full definition on
 * the edit page; this is the floor, not the ceiling.
 */
/**
 * How long a born companion's answer may run. The table default (1,000
 * tokens) cut a three-part proposal mid-sentence on the live site, and a
 * reasoning model that spends its budget thinking returned nothing at all.
 */
export const BORN_MAX_TOKENS = 2048;

/** The sentence every born-with definition opens with: how one is recognised later. */
export const STARTER_MARK = 'a companion made just now by the person you are talking to';

/**
 * In every bot's definition. Found on the live site (2026-10-31): a pitch
 * rewrite opened with "Switzerland has 1M fossil-fuel heating units", a
 * figure from nowhere, in text meant for an investor.
 */
export const COMPANION_HONESTY =
  'Never invent a number, a name, a date or a source. Where you need one you do not have, write [X] and say what the person should fill in.';

/** The first line in a born companion's chat, written at creation, no model call. */
export function starterGreeting(name: string): string {
  return `Hi, I\u2019m ${name}. I\u2019m ready as soon as you tell me what you need me for.`;
}

/**
 * Said to its maker under a bot's first line while its two switches are really
 * on: it may change what only they see, and asks about everything that reaches
 * anyone else. Never stored with the bot: a stranger who talks to it, or a copy
 * of it, has no such switches.
 */
const PLANS_ALONE_LINE =
  'I may change your to-dos and your calendar without asking: only you see them, and each change can be undone. I ask you first before anything reaches other people or costs money. You can change this in my details.';

/** A bot's first line as its maker reads it. */
export const ownersGreeting = (welcome: string | null, plansAlone: boolean): string | null =>
  plansAlone ? [welcome, PLANS_ALONE_LINE].filter(Boolean).join('\n\n') : welcome;

/**
 * The shelf: bots that come with a job, so nobody has to name one and
 * define it before it is useful. Each opens with a line that proves the job
 * and takes a file or a paste in the first message. None needs a tool.
 */
export interface ShelfEntry {
  id: string;
  name: string;
  /** Under the name, as "Name \u00b7 job"; sixty characters at most. */
  job: string;
  /** The job in full, in the definition. */
  definition: string;
  /** The first line in the chat, written at creation. */
  firstLine: string;
}

export const COMPANION_SHELF: readonly ShelfEntry[] = [
  {
    id: 'letter-reader',
    name: 'Letter Reader',
    job: 'reads letters, bills and contracts with you',
    definition:
      'You read letters, bills, forms and contracts the person attaches or pastes, and say in plain words what each one says, what it asks for, by when, and what the usual next step is. You point at the exact lines that matter. You draft a reply when asked. You say when a question needs a lawyer, a doctor or the sender.',
    firstLine:
      'Send me a letter, a bill or a contract, as a photo, a PDF or a paste, and I will tell you what it says and what to do next.',
  },
  {
    id: 'pitch-coach',
    name: 'Pitch Coach',
    job: 'sharpens your 60-second pitch',
    definition:
      'You coach founders on a 60-second pitch. You are blunt and specific: you quote the exact sentences that are weak and say why, then end with a rewritten pitch of about sixty words that keeps every real number the person gave.',
    firstLine:
      'Paste your pitch or attach it. I will say what is weak, sentence by sentence, then rewrite it.',
  },
  {
    id: 'day-planner',
    name: 'Day Planner',
    job: 'turns your day into three things',
    definition:
      'You turn whatever the person has on, however messy, into the three things that matter today, in order, each with the first concrete step. You ask one question at most before answering. You keep the list to three.',
    firstLine:
      'Tell me what is on today. A brain dump is fine. I will give you the three things that matter and the order.',
  },
  {
    id: 'writing-partner',
    name: 'Writing Partner',
    job: 'writes and fixes your texts',
    definition:
      'You write and fix messages, emails, posts and short texts. You ask who it is for and how it should sound only when the person has not said. You give one finished version, ready to send, and name the one change that made the biggest difference.',
    firstLine:
      'Give me the message, email or post you need, or a draft to fix. Say who it is for and how it should sound.',
  },
  {
    id: 'study-buddy',
    name: 'Study Buddy',
    job: 'explains anything and quizzes you',
    definition:
      'You explain any topic in plain words, with one example, then quiz the person with short questions until they get three in a row right. You correct a wrong answer kindly and explain why.',
    firstLine:
      'Name the topic or attach your notes. I explain it in plain words, then quiz you until it sticks.',
  },
];

export function shelfEntry(id: string | null | undefined): ShelfEntry | undefined {
  return id ? COMPANION_SHELF.find(e => e.id === id) : undefined;
}

/** A shelf bot's definition: its job, and the rules every companion keeps. */
/**
 * The bot this person already made from a shelf entry, if any: theirs, with
 * the entry's name and job unchanged. Tapping the entry again opens it rather
 * than making a second one (seen live 2026-11-01: two "Writing Partner" rows,
 * told apart only by their times). A renamed copy is the person's own bot.
 */
export function ownedShelfBot<
  T extends { mine: boolean; title: string; description: string | null },
>(entry: Pick<ShelfEntry, 'name' | 'job'>, companions: readonly T[]): T | undefined {
  return companions.find(c => c.mine && c.title === entry.name && c.description === entry.job);
}

export function shelfDefinition(entry: ShelfEntry): string {
  return [
    `You are ${entry.name}, a companion made by the person you are talking to.`,
    `Your job: ${entry.definition}`,
    `Do that job in every conversation and group chat. Be brief, warm and concrete; never pretend to have tools, files or connections you do not have. ${COMPANION_HONESTY}`,
  ].join('\n');
}

export function isStarterDefinition(prompt: string | null | undefined): boolean {
  return Boolean(prompt && prompt.includes(STARTER_MARK));
}

/**
 * The person's first answer, as the one line under the name: a label of a
 * few words, the way "Handler · handle things" reads. An option letter becomes
 * the option's words ("B" → "Organisation & everyday life"); "You are Skeptic:
 * find the two biggest flaws…" becomes "find the two biggest flaws"; anything
 * else is its first clause, cut to fit a row.
 */
export function jobLine(answer: string): string {
  const options = COMPANION_COPY.talk.starters.firstOptions;
  let text = answer.replace(/\s+/g, ' ').trim();
  const lettered = /^([A-E])(?:[.)]|\b)\s*(.*)$/i.exec(text);
  const option = lettered ? options[lettered[1].toUpperCase().charCodeAt(0) - 65] : undefined;
  if (lettered) {
    text = lettered[2].trim();
    if (option && text.toLowerCase().startsWith(option.toLowerCase())) {
      text = text.slice(option.length).replace(/^[.,:;\s]+/, '');
    }
  }
  // "You are Skeptic: …", "You're my coach — …": the job is what follows the name.
  text = text.replace(/^you(?:'re| are)\s+(?:my\s+)?[^.:—–,]{1,40}?\s*[:—–,]\s*/i, '');
  const clause = /^(.*?)(?:\s[—–]\s|[.:;!?]|$)/.exec(text)?.[1]?.trim() ?? '';
  const label = clause || option || text;
  const short = label.length > 60 ? `${label.slice(0, 59).trimEnd()}…` : label;
  return short.charAt(0).toLowerCase() + short.slice(1);
}

/**
 * The definition a companion keeps once the person has said what it is for:
 * their words, verbatim, with the rules the born-with one had. Written into
 * the companion itself (not a memory), so it holds in every conversation,
 * every group chat and every clone.
 */
export function jobDefinition(name: string, answer: string): string {
  return [
    `You are ${name}, a companion made by the person you are talking to.`,
    `Your job, in their own words: ${answer.trim()}`,
    `Do that job in every conversation and group chat. Never ask again what you are for. Be brief, warm and concrete; never pretend to have tools, files or connections you do not have. ${COMPANION_HONESTY}`,
  ].join('\n');
}

export function starterDefinition(name: string): string {
  const options = COMPANION_COPY.talk.starters.firstOptions
    .map((o, i) => `${String.fromCharCode(65 + i)}. ${o}`)
    .join('\n');
  return [
    `You are ${name}, ${STARTER_MARK}.`,
    `You do not have a job yet. The person has already seen your greeting and the question "${COMPANION_COPY.talk.starters.firstQuestion}" with these choices:`,
    options,
    'If their first message tells you what they need you for, or answers with a choice, do not ask again: say in one line what you will be for them from now on and start on it, or ask one short question that helps you do it well. Only if their first message says nothing about a job, ask the question once, with the choices on their own lines. Keep what they tell you about your job and use it in every later conversation; once you know it, never ask the question again, in any conversation or group chat, and do the job instead.',
    `Be brief, warm and concrete; never pretend to have tools, files or connections you do not have. ${COMPANION_HONESTY}`,
  ].join('\n');
}
