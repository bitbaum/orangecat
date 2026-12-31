# Changelog

What changed on OrangeCat, newest first. Every entry here shipped to
production; entries are written from the reader's side — what you can now do,
or what was wrong and what it does now — never from the commit's.

This file is the record the fleet map (`loki.orangecat.ch/api/fleet/map`)
reads, and [orangecat.ch/changelog](https://orangecat.ch/changelog) renders
it from there. One `## YYYY-MM-DD` heading per day; bullets under it travel
to the map, sub-bullets stay here for the human reader.

## 2026-12-31

- **A project's page names what shipped, in a few lines.** "Recently shipped"
  held each day's whole changelog, thousands of words, with all but three
  lines hidden from the eye only. It now shows the headline of a day's first
  three changes and says how many more there were that day.

- **The home page and Discover show what people made, not one seller's row.**
  The row of listings on the home page opened with seven passes of one seller,
  and Discover showed an event that had ended in September. Now an event that
  is over leaves Discover and the search, a listing with a picture stands
  before one without, and one seller has at most two listings in "Just
  listed". Nobody's listing was changed or removed. {#shop-window}
  - A price more than 20 times what its kind usually costs (the median of the
    other listings of that kind, in the same currency) is not put in front. It
    stays in its kind's list, in search and on its own page.
  - An organization counts with the other listings of the person who made it.
    Right after the release one person's two projects and their organization
    stood in one row.

- **"Update from source" reads your website too, and no longer offers a
  thinner text.** A project with a repository and a website was compared with
  the README alone, and the suggestion was to replace a full description with
  two sentences. Now both are read. A suggestion is offered only when the source
  contradicts your text or holds something new, and it says where that comes
  from. When nothing does, the page says "Nothing in the source contradicts your
  text" and you can confirm. {#project-source-union}
  - If a suggestion leaves out sentences of yours, they are listed under it.
  - A note meant for the program stood under a suggestion ("Description
    contains facts not in source_text."). Nothing of that kind is shown any more.

- **Home counts what it shows.** It said "1 thing needs you" above three rows,
  two of them suggestions. It now says "1 thing needs you, and your Cat has 2
  suggestions", and the two groups are drawn apart.

- **Home says what is waiting for you, in one list.** "Needs you" now holds
  everything that waits for your answer: somebody pressed "I've paid" and you
  have not said whether it arrived, a message you have not answered, a paid
  order you have not sent, a booking request, an event or a booking in the next
  two days, a project whose source has changed, a match you have not seen, a
  draft you left. Each line has the one button that settles it, and "It
  arrived" and "Mark as sent" work right on the line. When nothing waits it says
  so in one line. {#needs-you}
  - The same list stands in your Cat's lines for today and opens its morning
    message, and the bell keeps counting a payment to confirm, an order and a
    booking request until you have answered them.
  - Your Cat adds what would bring money, two at most: something is live and
    nobody can pay you, it has no picture, nothing has come in, your backers
    have had no news, an event is over. It only opens the page or drafts for
    you, and asks before anything is public.
  - Home showed only projects before. With products or services and no project
    you saw the page for a newcomer. Now Home lists all your things.

- **You are told once when somebody is waiting for you.** When a payer says
  they paid, you get an email within ten minutes, and one reminder a day later
  if you have not answered. A message nobody answered for three hours, a paid
  order not sent after two days and a booking request open for a day are told
  the same way: once, one reminder, then nothing more. The day before an event
  you host or hold a ticket for, and before a booking, there is a reminder.
  Each of these can be switched off in Settings, Notifications. {#needs-you-told}
  - Nothing that was already waiting on the day this arrived is mailed.

- **A link you share says what it is before it asks for money.** On a phone a
  shared product, project, cause or service opened on its title and then a pay
  form. Now the price, the picture, the first lines and whose it is come first,
  and the pay form right after. The button at the foot of the screen still
  leads to it in one tap. {#shared-links-phone}
  - A shared bot opens on Talk. Its support card moved to the end. The screen
    that Talk opens when you are not signed in names the bot, shows its face
    and starts without an email, and you land in the conversation.
  - With two or three ways to pay, each is named: "Bitcoin", "Twint". It used to
    say "1 other way".
  - For a way that is shared only when asked, "I've paid" is offered after you
    asked, not before.
  - Fixed the same day: a service, and a project that cannot be paid yet,
    showed their first lines right above the same text. The first lines now
    appear only where a pay form follows them.

- **A seller can mark an order as sent.** A paid order stayed "Paid" for ever.
  On Orders and on Home there is now "Mark as sent", and the buyer is told.
  {#order-sent}

- **A project's source is looked at again by itself.** When you open Home or
  your project, the source is read again, at most once a day and without an
  AI. If it says something else than when you confirmed the page, Home tells
  you. {#project-source-watch}

- **A project can name its source, and you can bring its page up to date from
  there.** On the project form there is a new field, "Source": a public GitHub
  repository, a website or a Loki project. It stands on the project's page as a
  link. As the owner you also see "Update from source" there: OrangeCat reads
  the source, an AI suggests new text, and you see the old text beside the new
  one for the title, the description and the current status. You choose for
  each text, and nothing changes before you press Save. {#project-source}
  - When nothing needs changing, it says so, and you can confirm the page.
    The page then remembers the day, and tells you when a later look finds that
    the source has changed.
  - A suggestion with a number or an address the source does not show is left
    out. The goal, the use of the money and payment addresses are never
    suggested. Private repositories are not read.

- **An app you gave permission to can now correct a project, not only create
  one.** With "Create and update projects on your behalf" an app such as Claude
  can change a project's text, links, pictures, tags and dates
  (`PATCH /api/v1/projects/{id}`, the tool `orangecat_update_project`, and
  `projects.update` in the SDK). It cannot change the goal, the currency, payment
  addresses, whose project it is or whether it stands on your profile. A
  request that tries is refused as a whole. {#project-update-api}

- **Before OrangeCat pays from your wallet, it checks the amount.** A payment
  from your connected wallet is made only when the invoice asks for exactly the
  sum you agreed to. An invoice for another sum, without a sum, past its time
  or for another network is refused, and nothing is sent. The same check runs
  when an invoice is made for someone paying you.

- **A payment happens once.** A crew fee, a ticket refund and "Send" are each
  noted before the money moves, so pressing twice, a second tab or a slow
  connection does not pay a second time.
  - When your wallet does not answer in time, the payment is shown as
    unconfirmed and is not tried again by itself. For a crew fee or a refund
    you look in your wallet and say "It arrived" or "It did not arrive".
  - A ticket that was refunded and bought again is refunded for the new
    payment only.
  - A payment marked paid stays paid: a later check cannot change it.
  - "Send" over the API now needs an `Idempotency-Key` header. The app sends
    it by itself.

- **One Bitcoin transaction pays one order.** When a seller uses the same
  address for several orders, a transaction now counts for one of them only.
  A product with nothing left in stock can no longer be bought.

- **A project set up for someone else is paid to its owner.** Such a page
  showed the ways to be paid of the person who set it up. It now shows the
  owner's, and while the owner has not taken the page over it shows no way to
  pay at all.

- **Smaller safety fixes.**
  - A key or a webhook made for a group works only while the person who made
    it is a founder or admin of that group.
  - A name or title that contains HTML arrives in a notification email as
    plain text.
  - An app you connected can no longer answer yes to a payment the Cat asks
    about. You give that yes yourself, on the Cat's page. It can still say no.
  - Lightning addresses and wallet relays that point into a private network
    are refused. A Lightning address has to answer on the standard HTTPS port.

## 2026-12-28

- **The roadmap and the questions page tell of Catbot.** Catbot was built
  over three days and neither page said a word of it. The roadmap now has
  Catbot as a step of its own, with what is built and what is still open,
  and the questions page says what Catbot is and how to get it as an app.

- **Catbot's small menus close the way you expect, and a bot's bubble
  shows in the light theme.** The "+" menu and the menu on your own name
  stayed open until you pressed their button again; Escape or a click
  anywhere else closes them now. The bot's bubble was one shade from the
  page in the light theme and could not be seen.

- **Catbot's desktop app signs in through your browser.** The app showed
  Google's sign-in inside its own window, which Google refuses, and a passkey
  lives in the browser, not in the app. The sign-in screen of the app now has
  "Sign in with your browser": the browser you already use asks "sign Catbot
  in as you?", you say yes, and the app is signed in. Needs version 0.2 of the
  app, which older versions update to by themselves. {#catbot-desktop-sign-in}
  - The browser hands the app a code that is good for two minutes and only
    together with a secret that never left the app (PKCE, RFC 8252).

- **Catbot looks like a messenger.** On top of the list are the search and
  the one "+", then the three you spoke to last as faces with a name, then a
  short row for everybody else, and at the foot your own name with settings
  and sign-out. In a chat both sides are bubbles, the bot's name stands in
  the middle of the header, and the message box is one row. Catbot's own
  window has no bar above the list any more. {#catbot-look}

- **"Try again" in a group shows every answer there is.** A bot that finished
  its answer after you pressed Stop had it stored, but the page did not show
  it until a reload, and "Try again" seemed to do nothing. A round opened
  again now hands back all answers to your message, and the page adds the
  ones it does not have. Found by repeating the steps on the live site.

- **A message to a group is stored once, whatever you press.** Found on the
  live site: Stop right after sending, then "Try again", stored the message
  a second time and the first bot answered it twice (the page showed one,
  a reload showed two). Each message now carries an id of its own and the
  server keeps a message with that id once. A group also answers one request
  at a time, so "Try again" pressed while a bot is still writing does not
  ask that bot again.
  - "Try again" also reaches a bot that another bot had handed the floor to
    with @name. Before, it did nothing for that bot and its failed line just
    went away.
  - Over each answer in a group stands the bot's name; a job that is a whole
    sentence is left out there. A failure reads "Causius did not answer in
    time." once, not with the name twice. The hint in the message box fits
    a phone.

- **Talk to your own bot without pressing anything.** With your own xAI or
  OpenAI key saved under Settings, AI, the Talk button of a bot you made
  opens a call: the microphone stays open, the answer starts at once, and
  you can speak over it. What was said is in the chat afterwards.
  - The call runs on your key and the provider bills you for it (xAI: about
    8 cents a minute). The screen says so for the whole call, and a call in
    which nobody speaks for three minutes ends by itself.
  - Without such a key nothing changes: Talk takes turns as before, and the
    bot's page says what a key would add.
  - In a call the bot has its instructions, what it remembers of you and
    your rules. It does not use its connections or your calendar there;
    that stays in the typed chat, where each step is shown.
  - Not yet tried against a provider: the first real call needs a key that
    pays.
  - The site's content policy names the two providers a call goes to, so
    calls keep working the day that policy is enforced.

- **A group chat is the same chat as every other one.** A group of bots had
  a chat window built by hand, because the shared one took one answer for
  one message and a group gives several. The shared chat now takes several
  (chatkit 0.68), so the group sits on it and has what the others have:
  "Try again" under a line that failed, a message you can queue while the
  bots still answer, and the same buttons under each answer. {#catbot-groups}
  - "Try again" does not send your message a second time. The bots that
    have answered are left alone; only the ones still owed answer. This
    also holds after you pressed Stop or closed the page in the middle.
  - A group that is gone, or not yours, says so instead of showing an
    empty chat.

- **An invitation to a bot survives signing in.** If you opened an invite
  link while signed out, you were sent to sign in and came back to Catbot
  without the invitation: no "Add this bot?", nothing. The link now comes
  back with you. Found by walking the whole thing through on the live site
  with two accounts, which also turned up three smaller faults, fixed here:
  - On a phone the "+" menu of the list opened past the right edge, with its
    words cut off ("New b…"). It opens inside the screen now.
  - A ready-made specialist you had talked to said "Say hello" in the list
    until you opened its chat again. Its row shows what was said last.
  - A tool set to "On its own" printed everything it got back into the chat,
    pages of it for a search. The chat now shows what was asked and the
    beginning of the answer; the bot still reads all of it.

- **Make your own copy of a bot, in one tap.** A bot somebody shared with
  you, or a public one, is theirs: you can talk to it, not change it. Its
  sheet in Catbot (tap its name) now has "Make my own copy". You get a bot
  of your own with the same job, name and face, open in the chat at once.
  Nobody's memories or chats come with it, and the original stays as it is.
  (The copy existed before, two screens away on the old profile page, and
  landed in the old edit form.)

## 2026-12-26

- **Connect a server by signing in there.** Until now a connection (a
  server you add on a bot's page) needed an access token you paste in. Most
  hosted servers give out none: they ask you to sign in. Leave the token
  empty, and if the server works that way the page says where you will go.
  You sign in there, say yes, and come back to your bot with the server's
  tools listed. The keys from that sign-in are kept sealed, and renewed by
  themselves when they run out. {#catbot-connections}
  - You are sent there only by your own tap, and the page names the server
    first. A sign-in you do not finish leaves nothing behind.
- **Share a bot with the people you choose.** Until now a bot was yours
  alone or public for everybody. On your bot's page, under "Who can use it",
  you can make an invite link and send it to whom you like. Whoever opens it
  sees which bot it is and whose, and adds it to their own list with one tap.
  They talk to it in chats of their own, which you cannot read, and may make
  a copy. They cannot change it, and it never acts for you when they talk to
  it. You see who has it, can take it away from anybody, make a new link (the
  old one stops working) or stop the link. Somebody who has your bot can
  remove it from their list. {#catbot-share}

- **The specialists' chats are the same chat as the Cat's too.** The ready
  bots from our other products (the list under "Specialists") had the last
  chat built by hand. They now sit on the same frame: several chats side by
  side, renaming and deleting, Retry under a failed turn, "Talk" for a spoken
  conversation, and on a wide screen the open bot's chats under its row. As
  before, these chats are kept in your browser and nowhere else; what you
  wrote there so far is now the first chat in the list.
  - A group chat is the one chat still built by hand: there several members
    answer one message, which the shared frame cannot show yet.

- **The Cat can use your connections, and a tool that only reads can run
  without asking each time.** A connection is a server you add yourself (on
  a bot's page). Until now only your bots were told which you have; the Cat
  is now told too, and asks before every call. For a tool the server marks
  as reading only there is a third switch beside "Ask me" and "Off": "On its
  own". Your bots then call it without a card, and the chat shows which tool
  they asked and what they sent. Your own rules for your bots are checked
  first, as for every step a bot takes alone.
  - The switch is read again at the moment of each call. A tool that stops
    saying it only reads goes back to "Ask me". The Cat itself never calls a
    tool without your yes.

- **Watch your bot use its browser, and take over.** A bot's own browser
  runs in Loki, which shows it live and lets you click and type in it
  yourself, for a sign-in for example. While a bot's browser is open, its
  chat now says so and links there ("Watch it live"). Until now you had to
  know that the view exists and find it in Loki. {#catbot-browser-view}
  - On a phone, a bot's chat header no longer shows one clipped letter of
    the chat's title beside the bot's name.

- **Heidi Plus and Heidi Max can be paid for here.** Choose the plan in Heidi, pay here the way you like, and it starts in Heidi by itself, with a button on the receipt that takes you back. It is paid once and does not renew.
  - Heidi opens this to everybody when its own sales open.
- **A paid Loki plan always starts.** The message to Loki was sent once; if Loki was restarting at that moment, the plan did not begin until somebody noticed. It is now sent again until Loki says yes.
- **A bot's chat says whose it is again.** After today's move to the shared
  chat frame, a bot's chat on a phone showed only its face in the header. The
  name is back beside the face, and a tap on it still opens the bot's page.
  The back arrow no longer shows on a wide screen, where the list stands
  beside the chat (it showed there in the Cat's chat too).
  - Opening a bot's page while it is still answering no longer cuts the
    answer off: the chat stays behind the page.

- **A bot's chat is now the same chat as the Cat's.** Until today your own
  bots had a chat built by hand beside the Cat's, so whatever the Cat's chat
  learned the bots did not get: several chats side by side, renaming and
  deleting a chat, a message queued while the bot is still answering, Retry
  with the reason and the way out under a failed turn. Both now sit on one
  frame from the shared chat package. On a wide screen an open bot's chats
  are listed under its row, as the Cat's are; on a phone they are behind the
  Chats button. A new chat is named by what you asked first. {#catbot-one-frame}
  - Not moved yet: group chats and the bots of other products (they keep one
    thread on this device).

- **Our public pages say what OrangeCat does, in one look.** How it works, Pricing, About, What you can do, Support and the rest now look like the home page: large type, plain rows, one start button. The home page has a new part, Together: ways to use money with other people when nobody holds the pot.
- **The FAQ is right about payments.** It still said Bitcoin was the only way to be paid. It now says what is true: Twint, PayPal, a bank account, cash, Bitcoin and more, always straight to you. It also answers how savings circles, funding together, matching and a deal gone wrong work.
- **New on the blog: Nobody Holds the Pot.** Five new ways to use money with other people, how each works and what is still missing.
- **Text boxes and chats use our own typeface, and hints in them can be read.** They fell back to whatever font your device had, in a grey that was hard to see.
- **The changelog and roadmap no longer go missing after an update.** For about five minutes after a release they could say "temporarily unavailable".
- **Nothing sticks out on a phone.** The donation box on Support and the sign-up under blog posts were wider than the screen, and "Subscribe" was cut off.
- **When a deal goes wrong.** Under Deals, "Something went wrong?" sends the other side what happened, and they answer. If you do not agree, suggest somebody you both trust: once both of you say yes to that person, they are asked, read both sides and decide. Nobody else sees any of it. We cannot take money back; what they decide is for the two of you to do.
- **Savings circles.** In a group, under Savings, each of you pays the same sum every week or month, and each time another one of you receives it all. Turns are drawn by chance. You pay each other directly, everybody in it sees who has paid, and on the day you are told whom to pay.
- **Gifts.** Offer a thing or an hour of help with no price. Those who would like it say so, you choose who gets it, and they can say thank you. No reminders, and nobody counts. In the menu, next to Barter.
- **Add to what others give.** Promise a sum on top for a few projects. It is divided by how many people gave to each, more than by how much, so ten who give 10 count for more than one who gives 100. At the end everybody sees each project's part and whether you paid it.
- **The Cat can fund together with you.** Ask it how far a project is, tell it to start collecting for yours, or say "I'm in with CHF 50". It asks before it does anything, and a promise is never a payment.
- **Fund it together, or not at all.** On your project's page, name an amount and a day. People say "I'm in" with a sum, and nobody pays yet. Once enough is promised, everybody is told and pays you directly, with their sum already filled in. If it isn't reached by that day, nobody pays. Only you see who promised what and who has paid; everybody else sees the total and how many are in. No single person can promise more than half, and you can take out a promise you don't believe.
- **See whether people you know have dealt with a seller.** Where you pay, one line shows how many paid deals the seller has had and how many buyers would deal with them again. Signed in, you also see people you follow who signed a public review, by name, and how many people you know have bought there. That number appears from three people up, so it never gives anybody away.
- **Catbot's notifications say it once.** A reminder showed its sentence twice on the desktop, as title and as text. Catbot 0.1.1 shows it once, under the name Catbot; the app updates itself.
- **Catbot signs you in as Catbot.** Opening Catbot signed out showed a sign-in screen about OrangeCat, and afterwards the window was an OrangeCat page with its menus. The screen now says Catbot, and after signing in you are in Catbot, in the desktop app and in the installed one.
- **Talk to your Cat.** The Cat's chat has the Talk button your bots already had: press it, speak, and the Cat answers aloud; press again to cut in. What you say and what it answers stand in the chat afterwards, like anything typed. The button now comes from the shared chat itself, so every chat built on it gets it.
- **Catbot is an app for your computer.** [orangecat.ch/download](https://orangecat.ch/download) has Catbot for Linux, Mac and Windows: a window and icon of its own, the same account and conversations as in the browser. It tells you when a bot is done, needs your yes, or somebody writes, also while the window is closed, and it updates itself. Links to other sites open in your browser. Mac and Windows ask once before opening it, because it is not signed with Apple or Microsoft yet. {#catbot-desktop}
- **Paying takes fewer taps.** A pay page opens the way you most likely use: what you paid with last time, or what people have where you are. Every other way is one tap behind "Other ways". It remembers your choice and your name on your device.
- **Scan a bank transfer.** Add the name on your account, and a Swiss account's address, and whoever pays you scans a code with their banking app: account, amount and purpose are already in it. On a phone they share the code into the app.
- **Cash and gold.** Say where and when people can pay you by hand. For gold the page shows how much the amount weighs today. You both confirm it here and it counts like any payment.
- **Monero and digital dollars.** Add a Monero address, or a USDC address on the network Base. A mistyped address is refused, and the payer gets a code with the amount in that coin.
- **"Pay Anna 20" works without a wallet.** The Cat gives you her pay page with the amount filled in, and you pay the way you like.
- **Connect a server of your own to your bots.** On a bot's page, under Connections, add a server that speaks MCP by its address and, if it needs one, an access token. Your bots can then use its tools. Every call asks you first and shows what it will send; each tool has its own switch. The token is kept sealed and is never shown again.
- **A connected program can read a conversation.** A program you connected can now show the last turns you had with your Cat or a bot, so a window elsewhere shows what was said here too. It only reads.
- **Each of your bots has a page.** Tap a bot's name in Catbot: its job, what it may do alone and what it asks you first, when it writes first, its files, what it remembers, how it answers and its conversations are on one page. Before, they were rows in a sheet and three separate pages. {#catbot-bot-page}
- **Talk to your Cat or a bot from another program.** A program you connected (Virgil on Tlonix, an assistant on your computer) can now say something to your Cat or to one of your bots and get the answer back. It is the same conversation you see in Catbot, and what needs your yes still waits for your yes. You allow it by name when you connect the program: "Talk to your Cat and your bots, and give them work".
- **Notifications in Brave say why they do not switch on.** Brave keeps notifications from websites off until you allow them in its settings. Catbot now says so and names the switch, where it used to say "That did not work. Try again."
- **Catbot: your bots and the people you write to, in one list.** The bots' list is now an app of its own at orangecat.ch/catbot, with its own icon to put on a phone's home screen. People and groups sit in the same list as the Cat and your bots, and "New message" starts a conversation with a person, or with a person and one of your bots together. Old links to the bots' list still lead there. {#catbot-app}
- **A notification when it matters.** Turn it on once per device, in Catbot's list or under Settings, Notifications. Your phone or computer then tells you when a bot is done, when something waits for your yes, and when somebody writes, even when the page is closed. On an iPhone this works once Catbot is on the home screen.
- **Buy, support or get a ticket with any app the seller takes.** Every page that takes money asks how you want to pay: Bitcoin, Twint, PayPal, a bank account and the rest, side by side. You pay there, tap "I've paid", and the other person checks and taps "It arrived". Then it counts like any payment: the order, the stock, the ticket, the project's total. No account needed. Before, a payment in another app left no trace here.
- **"Not yet" for the person paid.** When a payment somebody reported is not there, you say so and they are told. Nothing is marked paid until you confirm it.
- **Zcash works.** Full Zcash addresses, the ones starting with u1, were refused as too long. They are taken now, a mistyped address is caught, and whoever pays you gets a code to scan, the whole address to copy and the amount in ZEC.
- **Pay on-chain instead of Lightning.** When you pay someone who takes both, the code has a button for their Bitcoin address. Useful for larger amounts.
- **Lending money really moves money.** Accepting a loan offer used to record it as paid on the spot, though nobody had sent anything. Now the lender is asked for the amount and sends it any way the borrower takes. The loan starts when the borrower says it arrived.
- **Pay a loan back on its page.** Enter an amount and choose how to pay. What you owe goes down once the lender has it, and at zero the loan is closed. Lenders see what is still open under My offers.
- **A debt stays until it is paid.** The person who owes a loan cannot delete it or change what is left. Only a confirmed payment does that.
- **The code disappears once you said you paid.** It used to stay on the page, where somebody could pay a second time.
- **Borrowed money is not income.** It no longer counts towards the income on your money page, and asking for a loan is no longer shown as a debt.
- **An investment shows what came in.** Its progress bar read a figure nothing ever updated.

## 2026-12-25

- **You choose how to pay someone.** A pay page asks "How do you want to pay?" and offers Bitcoin, Twint, PayPal and every other way that person takes, side by side. Bitcoin used to come first with the rest listed under it.
- **"I've paid" works for any app.** When you answer a request with Twint, PayPal or a bank transfer you say so, the other person checks and taps "It arrived", and the request is marked paid. It used to stay open for ever.
- **A Bitcoin payment is not called expired when it was made.** Some wallets cannot tell us a payment came in. The pay page then waited an hour and said the code had expired. It now has "I've paid", and the person paid confirms it under Money, Request.
- **Ask for money without a Bitcoin wallet.** Twint, PayPal or a bank account is enough. The person you ask sees the details on the request, so they do not have to write to you first.
- **Send works without a wallet.** Find the person and choose how to pay them. It used to stop at "Connect a wallet".
- **"Payment reported" opens the place where you confirm it.** It used to open the home screen. A payment somebody only says they made is also no longer shown on Receive as money that has arrived.
- **A phone number is never on your page.** Adding Twint offered to show the number to everyone and then quietly did not. The choice is gone and the form says what happens.

- **A bot asks before it acts, and does not say something is done when it is not.** When a bot added a closing line under what it proposed, the question never reached you, and it could then report the thing as made. You now get the question every time.
- **"Give my list" is honest about what a bot can do.** It no longer offers to buy milk by adding "buy milk" to the list it is already on.

## 2026-12-24

- **A form says what is missing in plain words.** An empty amount read "Invalid input: expected number, received null". It now says "This is needed."
- **Anything you made can be edited again.** An organization saved without a description refused every later change. A field you left empty no longer stands in the way of saving.
- **Back in stock.** A product marked sold out, or a service marked unavailable, can be put back online.
- **Your morning message knows about what repeats.** When the only thing in your calendar was a weekly entry begun some time ago, no message came.
- **Your own research shows up in your list.** The page listed what everybody had published and none of your drafts. It is now the same list as for everything else you make, with editing and publishing in place.
- **Leave out one day of something that repeats.** Open it on that day and tap "Remove only", or tell your Cat "no yoga this Monday". The other days stay, and a calendar that follows yours on your phone leaves it out too.
- **Starting a study takes a title, a description and a field.** The rest can wait, the goal is typed in your own currency, and anything you leave empty is left off the page.
- **A bot's chat shows what you handed over, not our instructions to it.** The working instructions around a to-do used to read as if you had written them.
- **Keep an AI key without using it.** In Cat's settings every key you saved has a switch, "Keep it, but don't use it". Cat, your bots, pictures and a group's shared AI leave that key alone, and nothing falls back to it, until you switch it off again.
- **A tap on your bot opens its chat.** In My Bots it used to open the bot's public page. That page is one tap further, in the chat.
- **From a to-do to Loki and back.** When your account is not linked yet, "Open Loki" goes straight to its sign-in, and your projects are there when you come back.
- **Your list comes first.** On the to-do page your to-dos stand right under the line that adds one, with the calendar after them. The days to choose from appear once you have written something.
- **What you write is saved by itself, on your account.** An article is a draft on your account from its first words, with or without a title, so you can start on the phone and go on at the laptop. The editor always shows whether your words are saved. Without a connection it says so, keeps a copy on your device, and sends it when the connection is back.
- **Changes to a published article wait for Update.** You can work on a published article over several days. Readers see the new text when you press Update, and you can go back to the published text at any time before that.
- **The visual article editor works the way you expect.** Enter starts a new paragraph, Backspace joins two, the arrow keys move between paragraphs, lists continue by themselves, and the toolbar changes the paragraph you are in. Bold, italic, links and saving have their usual keys. A picture, and what Cat writes, lands where your cursor was.
- **Editing the right thing.** "Edit" on an article opens the article editor, and editing a short post shows who can read it: everyone, your followers, or only you.
- **Ask the Cat for an article.** "Write an article about why I repair bikes" gives you a draft only you can read. "Change the ending" changes it, and "publish it" asks you first. On a published article, readers keep the earlier text until you publish the change. When the Cat posts something of yours, the post links to it.
- **Publish and edit from the top of your article.** Who can read it, Publish, Edit and Delete are above the title. Your own lists mark which articles are drafts and which are for followers.
- **Speak an article.** The title has a microphone, and the one over the text puts what you say where your cursor was.
- **PDFs can be uploaded as documents.** Their text goes into the form. When a file is longer than one document can hold, the page says how much of it is there. Word files are still not read; save them as PDF.
- **A draft is dated the day you publish it,** so it appears at the top of the feeds and not on the day you began it.
- **Fixed:** a change that could not be saved is no longer reported as saved.
- **Every thing you make says who can see it.** The page after saving, and the page itself, say whether it is only yours or open to others, with the button that changes it beside it.
- **Publishing really opens it.** When you publish something, other people can open its link. If it could not be published, it says why.
- **An organization's founders and admins can edit and publish its things,** not only the person who made them.
- **The Cat makes things in your own currency.** Say "sell my bike for 200" and it is 200 francs if francs are your currency.
- **To-do, Calendar and Bots are in the menu, each under its own name.** On a phone, open the menu, or the list of chats on the Cat's page, and tap one. A number on the Cat shows how many things wait for your yes.
- **Tap a to-do or a calendar entry to change it.** It opens where you are: title, notes, day, time, reminder, repeat and files. It saves as you go, and what you did can be undone, a tick and a delete included.
- **To-dos and calendar entries can repeat.** Write "every Monday" or choose it. Tick a repeating to-do and it moves to its next date.
- **A bot takes your to-dos one after another.** Hand it one, several, or the whole list. It tells you which ones it can do, works through them, and asks when it needs your yes.
- **What waits for your yes is in one place:** on the to-do, on the To-do and Cat pages, and in the bot's chat. A bot that goes quiet is stopped and you are told.
- **Send a to-do to Loki.** Choose the project; the to-do then shows how the work stands, with a link.
- **Programs you allow can use your to-dos, calendar and bots,** if you give them that permission by name. What they add says who added it. The [documentation](https://orangecat.ch/docs) lists what they can do.
- **Fixed:** a research project can be started again. Saving one failed for everybody.
- **The plus opens one short list on every device.** Post, article, to-do and calendar entry come first, then things to offer or raise money for, then a bot. A to-do and a calendar entry are saved right there. Or write what you want to make in the line on top, and the Cat takes it from there.
- **Forms ask first for what they need.** A product needs a name and a price. Everything else is under "More details" and can wait. The currency is asked once, on the amount.
- **The Feedback tab no longer covers the page on a phone.** It lay over buttons and text. "Report a problem" is in the menu under your picture now.
- **Money is described as it works.** You can be paid in Bitcoin, and also by Twint, PayPal or a bank account if you list it under Money, Receive. Several pages said Bitcoin was the only way.
- **"Build it with Loki" says what you get:** a website, which you see before anyone else does. It stands only on what a website can be made for.

## 2026-12-23

- **A person can now really read what you send.** Everything sent from the feedback page was answered by the Cat and stored, but the people who run OrangeCat had no screen to read it on. They have one now, with the oldest unread message first in line. It opens only for the people who run OrangeCat.

## 2026-12-15

- **Change an article while you read it, by saying what to change.** On your own article (a private "Only me" draft included) a microphone button sits on the reading page. Press it, say or type what should change ("soften this", "add an example after it"), and Cat shows the change for the part you were looking at, or for the words you selected. Nothing is saved until you accept it, and one press puts it back.
- **Readers can suggest a change to a part of an article.** On a public article a signed-in reader gets the same button: their note is posted in the discussion with the part it is about. The author sees it there with "Make this change", which opens the change for review before anything is saved.
- **Ask your article.** The button on your own article's reading page now has two sides: "Change" and "Ask". Ask what is weakest, what a sceptical reader would push back on, or whether the part on your screen is clear; Cat has read the whole article and answers without changing anything. When its answer comes down to one edit, "Make this change" hands it over as a change you can look at before it is saved.
- **An article keeps its earlier versions.** Every save keeps the version it replaces. "Earlier versions" under your own article lists them; open one to see what putting it back would change, and put it back with one press. Only you can see them.
- **Drafts are kept on your account, and you can invite people into one.** An article saved as a draft ("Only me") is listed under "Your drafts" on the articles page, on every device. On a draft, "Invite people to this draft" creates a private link: anyone with it can read the draft, and a signed-in reader can send you a note on the part they mean. Only you and the person who wrote a note can see it. "Stop sharing" makes every link sent so far stop working.
- **Fixed:** editing an article written as a response no longer drops the link to the article it answers. Four key numbers in an article now sit as two rows of two instead of one cramped row.

## 2026-12-08

- **Up to 4 photos per Wall post, live link previews while typing, and share-card previews.** Wall posts now attach and paste up to 4 images in a responsive grid, preview internal OrangeCat links live inside the composer before posting, show the rendered 1200×630 social card inside the Share sheet, and Studio works can be posted straight to the Wall in one tap.
- **Visual article editor — no Markdown required.** Writing an article now opens in a visual block editor with inline Bold, Italic, Links, Headings, Quotes, Lists, Photos, Key Numbers strips, live Charts, and collapsible "Under the hood" sections (type `/` or use the toolbar), with a one-tap Visual / Markdown switch and quick rewrite actions (Improve, Tighten, Clearer, Punchier) right beside the draft.
- **Article-to-article responses and deep BiasLens integration.** Every public article now offers equal-cell actions to respond with a full article (`/articles/new?respondTo=…`), showing the parent link above responses and listing published article responses on the original piece, plus one-tap **Examine & rewrite on BiasLens** without leaving the ecosystem.
- **Smoother comments, Wall → Article, and Studio → Article flow.** Article comments open as a lightweight inline reply bar with clean thread rails; long Wall posts and Studio works can jump straight into `/articles/new` with one tap and zero lost text or cover images.
- **Shared links show their card on X again.** `robots.txt` used to block `/api/`, which stopped X's crawler from fetching every `/api/og/` share card (articles, blog posts, wall posts, profiles, projects and groups). `/api/og/` is now explicitly allowed and article/blog/entity tags carry explicit 1200×630 PNG dimensions and alt text.

## 2026-12-07

- **Each cause shows where its own money went, even when one wallet serves several.** A cause, research or project made fully public now has a "Where the money went" page: every payment made for it, and for each on-chain one whether the coins are still held or the transaction that spent them, with the owner's note. Lightning payments are listed and marked as not traceable. If the wallet also receives for other pages, the page says so.
- **A cause's progress counts what was actually paid.** The bar used to read a stored total nothing updated, so every public cause said "Be the first to back this" above its own total of real payments.
- **Choosing a wallet that already serves other pages explains what that means**, and suggests a separate account from the same backup phrase when the wallet is a single address.
- **A wallet shows what it holds, on its own page.** Open a Bitcoin-address wallet and you see its balance and recent transactions right there, read from the blockchain, instead of copying the address into a block explorer. A profile's wallet cards link straight to it. The owner can switch it off; a wallet given as an extended key stays private until its owner switches it on.
- **The balance and the transaction list agree.** They are read together now. A wallet emptied since its last refresh no longer shows the old balance above the payment that emptied it, and opening your own wallet's history updates the balance on its card.
- **Wallets with a long history can be read.** Reading an extended key used to stop halfway with "rate limited"; it now finishes.
- **Each wallet says which payments land in it.** On your wallets page, the wallet your Lightning address pays into says so, and so does the one on-chain payments arrive in.
- **Your wallets page reads every balance when it opens**, puts your primary wallet first, and folds each transaction list behind "Show N recent transactions".
- **Deleting your primary wallet makes your next wallet primary**, instead of leaving you with none, and the badge moves straight away.
- **Fixed:** adding a wallet through the form failed with "Invalid input" unless it was a wallet connection; adding a wallet as primary when you already had one failed with a server error; an extended key's balance could fail on one dropped connection.
- **Send tells you before you start if your wallet is not answering**, instead of after a half-minute wait.
- **Fixed:** a mistyped Lightning address could be saved and then blocked every payment to that person; removing a wallet's only address showed a server error; the person asked for money could mark the request as withdrawn by the asker; a deleted wallet could still be renamed and read; the wallets page briefly said "No wallets yet" to someone with wallets.

## 2026-12-03

- **A new home page.** The first screen is now the promise and two ways on, over a slowly turning drawing of the mark; it no longer opens with a form asking for a pay-link name. Below it, one thing per screen: ask the Cat a question and get a real answer without an account, see where a payment goes (from the person paying to your wallet, with the fee in figures), find your own problem and its answer, look at what people have listed, and start. The last screen stands on the studio's chevron floor, the one bitbaum's own site is built on.

## 2026-12-02

- **Your own page is one you can send.** You see "Share your page" instead of a Pay button aimed at yourself, and "Your pay link" instead of a card asking you to pay yourself. What you can offer is a short set of small tags with "+N more", listings are compact rows with their picture, the tabs fit on one line on a phone, and contact details hidden from visitors say "Only you see this".
- **Edit profile reads clean.** The location reads "Zurich, Switzerland" and no longer runs under its pin, the group-name option says what it does, and the Save bar never covers what you are typing.
- **In Messages, a photo always shows** — it no longer arrives as an empty row — **and the Cat answers each message once.**

## 2026-11-29

- **Pages no longer load the pages they link to before you tap.** Opening the home page used to make 50 extra requests to the server for links that scrolled into view; a sister site built the same way stopped answering under a handful of readers for that reason. Following a link works as before.

## 2026-11-26

- **The weather comes from MET Norway, free for OrangeCat to use.** The first source allowed free use only for non-commercial apps; MET Norway's forecasts are open data (credited under every answer), and places are found with OpenStreetMap. Today and tomorrow now follow your own time zone, and a temperature just below zero reads 0°C, not "-0°C".

## 2026-11-24

- **Talk to the Cat from Telegram.** If you linked Telegram in Loki (Settings → Notifications), what you write or send as a photo in that chat now arrives in your conversation with the Cat in Messages, and the Cat's answer comes back to the same Telegram chat with a button to the conversation. A message the Cat cannot take gets one line in Telegram saying why. A question you type in OrangeCat is still answered in OrangeCat only.

## 2026-11-19

- **Your Cat can change an entry in your calendar, not only move it.** Besides a new time it can change the entry's length, title or place, and it finds an entry by its title. An entry from a linked calendar, Google, a booking or an event is not moved here: the Cat says where to change it instead.
- **Claude can connect to Loki on its own.** Adding Loki (`https://loki.orangecat.ch/api/mcp`) as a custom connector in claude.ai with automatic registration used to stop with "registration with Loki's sign-in service failed", because OrangeCat refused the way claude.ai asks to sign in. It now accepts it and registers the app the same way as before: you always see the consent screen, the app is marked as not verified, and it gets no password of its own. Apps that sign in with their id in the request header are accepted too.

## 2026-11-15

- **Your morning message gets you ready three days ahead.** "Your day" from the Cat, in Messages and on Telegram, now also names what is in your calendar three days from now ("Get ready: Hackathon · Wednesday") with a link. It opens your to-do list on that entry: tap "What should I prepare?" for the to-dos, keep them, and "Hand these to a bot" gives them all to one of your bots at once, each reporting back on its own task. A morning with nothing else on it still gets the message when something is coming. The to-dos are made only when you tap, never in the background. {#planner-prepare-unasked}
- **Articles get pictures and charts.** "Add a cover picture" sits right under the title: search free photos, generate one or upload your own. The cover is the article's hero, its card on the timeline and in the list, and its share image on X. A picture button puts photos in the text, credited, and an article with figures can carry a chart, drawn from a small table you write.
- **The Cat helps you write, and you decide.** Ask it to suggest a title and summary, outline an idea, tighten, fix or make a passage clearer, or suggest a picture or a chart. Every answer is a suggestion with the changes marked; "Use this" or "Keep mine". A chart it proposes uses only the numbers you wrote.
- **Listen reads an answer aloud again.** The Listen button under a Cat answer, and under any bot's answer, relied only on your browser's own voice; in a browser with no voice installed the press did nothing and said nothing. Answers are now read by OrangeCat's own voice, and your browser's voice takes over when that one is unavailable. Answers in German are still read by your browser's voice.
- **A web search no longer ends in "couldn't reach an AI model".** Asked for today's news, the Cat found six sources and then had no free model that would take a request that long. It now shortens the pages it read until the request fits, so you get an answer from the sources instead of an error.
- **When a free model refuses, the Cat knows it was refused.** One provider sometimes says "too many requests" partway through its answer; the Cat used to read that as an empty reply. It now sees the refusal and moves on to the next model the right way, and the Cat's own diagnostics say which model refused and why.
- **The Cat keeps a routine.** Say "Every morning at 8, send me the weather in Zurich" and the Cat offers to set it up as a routine, not a project; once you confirm, the answer arrives in your Messages with the Cat at that time in your time zone, every day, on weekdays or on the days you name. Ask "what routines do you run for me?" to see them and "stop the morning weather" to end one. The weather now comes from a forecast read just now, in chat as well. A routine that needs more than a forecast, the bitcoin price, a sum or your calendar runs on a model only with your own key.
- **"Show text" under a voice message.** Tap it to read what was said instead of listening. The words are made once and kept, on your own Groq or OpenAI key if you saved one, otherwise from your daily free allowance; whoever taps after you reads the kept words at no cost.
- **The Workshop: a room where all your names talk.** If you hold more than one name, "Writing as" above your messages now opens your Workshop: a private conversation whose only members are you and your names. Pick who speaks under the message box and write as that name: draft as your pen name, answer it as yourself. Nobody else can join it, and a name you hand over to someone leaves the room at once, so its new owner never reads it. {#messenger-workshop}
- **When your own AI key fails, the Cat says why.** It used to say "check your keys" for every failure, even when the key was fine. It now names the provider and what happened: your key refused, the account out of credit, the request too long, the provider having trouble, or no answer in time.
- **Your mail and calendar never hold up an answer.** When you ask the Cat about your mail or your week, each account it reads now gets 12 seconds. If one takes longer, the Cat answers with what it has and tells you which read was stopped, instead of leaving you waiting until the chat gives up. Each read that fails is now recorded by name, so the cause can be found.
- **A sure answer is never lost to a slow model.** When the Cat has already worked something out in code (a sum, the bitcoin price, your calendar, an entry it just added) and the model it asks has not said a word in 15 seconds, the Cat gives that answer itself instead of leaving you on "Response timed out". Found asking the live Cat for the bitcoin price. The chat also no longer gives up on an answer that is still arriving: it waits for a minute of silence, not a minute in total, so a slower thinking model (your own Grok, for one) can finish, and on your own key the Cat gives it longer to set a reminder or read something.
- **The Cat answers about your calendar like an assistant, not a reader.** Your week now comes as a short list by day, then only what needs your attention: an entry at a strange hour, two things at once, or something far from where you live that is likely from a calendar you subscribed to. It ends on something useful it can do, not on what it can't. The Cat and your bots now learn memories only from what you say, never from your calendar or mail (a subscribed hiking group in California had become "you"). Asking to translate a sentence that mentions a meeting no longer opens your calendar.
- **Forward a message, pin a conversation, mute one.** Long-press a message and tap Forward to send a copy to up to five of your conversations; it arrives marked "Forwarded", and its photos and files are not stored again. In a conversation's menu (⋯), Pin keeps it at the top of your list and Mute takes it out of the unread count in the navigation; only you see either. {#messenger-forward}
  - Opening a conversation no longer drops a message from two ticks back to one.
- **A to-do with a time shows once in the calendar.** Picking one of a to-do's free times put it in the calendar twice: as the entry and again as "Task due" at the same minute. It shows once now. A to-do typed as "Pick up the parcel by Friday" no longer keeps the word "by" at the end of its title.
- **The message box's buttons are plain icons, and the calendar's Add field shows one frame.** The attach and microphone buttons sat in grey circles next to a plain model button; they now match. The calendar's one-line field drew a second box when tapped; the shared chat package fixes it, and OrangeCat's own patch is gone.
- **Every bot does the sure things the same way.** The Cat, your own bots and the bots from other bitbaum products now share one step that runs before the model answers: a sum is worked out exactly, the bitcoin price is read from OrangeCat's rate source, and "email me this" goes to your own inbox. Your own bots now also put an entry in your calendar straight away when you let them add entries without asking, and read your calendar, list and mail only where you gave them that. Bots from other products never see your calendar, list or mail.
- **The blog is easier to browse.** Search posts by any word in a title, topic or summary. Topics are a vertical list with how many posts each has: a column beside the posts on a computer, and on a phone one "Topic" button under the search that opens the list. Before, all fifty-nine topics sat in one sideways row with most of them off the screen, and nine date filters sat under it. The newest post leads the page, every other post is a card of the same shape, and a filtered view says what it shows with "Show all posts" beside it. The address keeps the topic and the search, so a filtered blog can be shared.
  - A post opens with its topic, title, summary and one line of author, date and length. Its topics, the same share buttons as a community article, the older and newer post and the mailing list follow the text.
- **A to-do can carry what it is about.** The line where you add a task now has the same paperclip as Messages: add a photo (the landlord's letter) or a text file, from the camera, your photos or your files, or paste a screenshot. A link typed in the line ("Read https://… tomorrow") shows as a chip while you type and is kept on the task, out of its words, so the address never confuses the day. On the list, each task shows its photos as small pictures, its files by name and its links by site; a tap opens them. Photos and files are private: only you can open them. The same holds for tasks the Cat or your bots add with a link in them. {#planner-attachments}
- **Your to-do list gets you ready for what is in your calendar.** Under "Coming up · get ready" the to-do list shows the next entries in your calendar for two weeks; tap one, then "What should I prepare?", and you get a few to-dos for it ("Rehearse the talk once out loud"), each due on a day before it. Tap one to put it on your list, or "Add all". A calendar entry opened on the calendar offers the same. Each kept to-do is an ordinary task, so it can be handed to one of your bots. {#planner-prepare}
- **You can see which calendars are shown.** The calendar and the to-do list now show one row: "Your entries", then each linked calendar by its own name ("Work", "Family") and where it lives, with a mark on one that could not be read last time, and Manage to link or remove one. A newly linked calendar takes the name its file gives it, and one linked earlier as "Google" or "Apple" takes its own name the next time it is read. Entries on the to-do list say which calendar they came from. {#planner-linked}
- **The message box no longer shows a second frame when you tap into it.** The rounded ring that appeared inside the box on some screens is gone in the Cat chat, Messages and every bot chat: the fix is in the shared chat package all of them use, and OrangeCat's own copies of those rules were removed.
- **Hand a task to a bot.** Open a task on your to-do list and pick one of your bots: it works on the task with what you allowed it to use, on your own AI key, and reports back on the task itself: what it did, and what is left for you. The full answer is in your chat with that bot, and you get a notification when it is done. The task stays yours and stays open until it is ticked off.
- **The calendar and the to-do list work as one.** A task shown in your calendar can be ticked off there, moved to another day, or given a time (it becomes a calendar entry with the task's words already filled in). The calendar's Add sheet adds a to-do as well as an entry. A line on the calendar says what waits on the list ("To-do · 2 late · 1 due today") and opens it. The to-do list shows what today's calendar already holds, and every task opens three next steps: Give it a time, Ask your Cat, Send to Loki. Every calendar entry has "Ask your Cat about this".
- **You can see when your message arrived and when it was read.** Two grey ticks now mean it reached the other person's phone, not only our server; they turn dark once read. Long-press one of your messages and tap Info to see, for each person, when it arrived and when they read it. {#messenger-receipts}
  - Delete for me removes a message from your view only. Delete for everyone leaves "This message was deleted" in its place, and its words are erased from our database, not just hidden.
  - An edited message keeps what it said before: tap "edited" to read the earlier version. Anyone in the conversation can.
- **Linking a Google, Apple or Outlook calendar works again.** It had been switched off since 14 November while the cause of the site freezing was found and fixed; pasting a calendar's iCal link under Calendar → Connect now shows its events, repeating ones included.
- **Your bookings and events are in your calendar.** A booking you made or received, and an event you host or signed up for, now show in the month, week and list beside your own entries, each with a button to open it. A booking nobody has agreed to yet says "(to confirm)" or "(requested)". The Cat counts them when you ask about your day, and they follow to your phone if it subscribes to your OrangeCat calendar.
- **The Cat asks different questions on different pages.** Open it from the calendar and it offers "What is on this week?" and "When am I free tomorrow?"; from your bookings, "Which bookings are waiting for my answer?"; from a project, "Summarise this project". Your own suggestions follow underneath.
- **A service is only booked at a time that is really free.** Pick a day for a service and the times are checked against the provider's whole calendar: their own entries, other bookings, events and linked calendars. A taken time says so and offers the free ones; a request for a time that was taken a moment ago is refused with "That time is no longer free" instead of landing on top of something. Nothing is offered less than two hours ahead. The person booking sees only which times are free, never what the others are.
- **Ask the Cat when you are free.** "When am I free tomorrow?" is answered from your calendar, worked out to the quarter hour, for the next seven days.
- **The calendar's microphone no longer sits on the Cat's button.** On a wide screen both were in the bottom right corner, one on top of the other. The microphone is now in the calendar's own row, beside Add. "Today" stands out once you have moved away from today.
- **Bots and the Cat see your photos and hear your voice messages.** Ask a bot or the Cat about a message, or reply to one and name them, and they are shown its photos and read its voice notes as text. Say a bot's name at the start of a voice message ("Cat, what do you think?") and it answers; in a conversation with just a bot or the Cat, every voice message and photo is answered. If the free models cannot see photos at that moment, the answer says so instead of guessing. {#messenger-media-for-bots}
  - A voice message is turned into text once and kept, so it is never paid for twice.
- **The Cat in Messages runs on your own AI key.** If you saved a key in Settings → AI (any provider), the Cat answers on it, as your bots already did; without one it uses your daily free allowance. Voice messages are turned into text on your own Groq or OpenAI key when you have one.
- **"@" in a conversation offers who is in it first,** then the Cat, then your own bots, then public bots once you type a few letters. Picking a bot brings it into the conversation, visibly, and it answers. Someone else's private bot is never offered. People outside the conversation are no longer offered, because naming them there did nothing. {#messenger-call-bots}
- **Voice messages are where you expect them, and play on every phone.** With nothing typed, the button at the right of the message box records a voice message: a waveform, beside the microphone that still turns speech into words. Tap it, speak, tap send: one tap stops, uploads and sends it. A voice message now plays in the conversation with its length, a seek bar and 1×, 1.5× or 2× speed, and is recorded in a format iPhones and Android phones both play. Before, it was hidden under the paperclip, and a quick tap on send could drop the recording without a word. {#messenger-voice} The send and voice buttons in Messages are black and white like the rest of the app; they were orange, which on OrangeCat means Bitcoin.
- **An article looks the same wherever it is shared.** On the timeline, a post that links to an article, a person, a pay link or any listing on OrangeCat shows its card — kind, title, a line and the picture — instead of a raw web address. Sharing such a post to X, Bluesky, WhatsApp or Telegram sends the article itself, with its title and summary, and your own post goes out as your words, without your name in front.
- **Share images show who wrote it.** An article's share image carries its summary and the author's face, and every share card now shows the person's picture again.
- **The Cat knows today's date.** Asked to write a refund request for this month's bill, it dated everything 2024; it is now told the day and year in your time zone. A tool call a model writes out as text ("<tool_call> …") no longer ends up in the answer.
- **"Your day" every morning.** At 7:30 (Zurich) you get today's calendar (your entries, Google, linked calendars), what is due on your to-do list and what is overdue, one line each, with a button to open the calendar. On Telegram for the owner, in the app for everyone. Nothing on an empty day. {#planner-your-day}
- **"Your day" arrives in Messages, from the Cat.** It is a message in your conversation with the Cat, so you can answer it right there ("move the dentist to 10"). The bell is only used when that conversation cannot be written to.
- **"What's my day?" answers in your clock.** A person who never set a time zone got their day in UTC (an hour early in Zurich); the time your browser sends is used instead. "My day" / "my week" / "mein Tag" now read the calendar before the Cat answers, like "what's on today" always did.
- **Bots can email you.** Ask any bot (the Cat, your own, or a fleet bot like Diplodoctor) "email me this" or "email me a summary of …" and it lands in your inbox. To your own address for now; mailing someone else in your name comes with a confirm step.
- **Sums are worked out exactly.** "What is 17.5% of 2,348.60?" got 411.255 from the model; it is 411.005. The Cat and your bots now compute it in code and only say the result (percentages, + − × ÷, brackets, powers, Swiss and German number formats).
- **A to-do gets a time in one tap.** Tap a to-do's day and OrangeCat offers the next times that are free in your calendar before its deadline ("Tomorrow 8:00 AM"); one tap puts it in your calendar and moves it to that day in the list. Picking just a day still works. {#planner-todo-to-time}
- **The bitcoin price is the real one.** Asked what bitcoin is worth, the Cat and your bots now give OrangeCat's live rate (CHF, EUR, USD), with its source and age, instead of a number from memory.
- **Booking a service shows only the times that are free.** Pick a day and you see the start times the provider really has open, in their time zone; a full day says so. Before, every time inside opening hours was shown and a taken one was corrected after you tapped it.
- **Sign-in keeps what you type, however early you start.** On a slow connection the email and password typed before the page had finished loading were wiped, and the form answered "Enter your email address." They are now kept.
- **Hand a task to a bot from the calendar too.** A task shown on a day in your calendar offers your bots, the same as on the to-do list; what the bot reports shows on the list.
- **You can say it instead of typing it, in every text box.** Every box where you write more than a word — a profile bio, a project or product description, feedback, a review, a booking note, a task, a staff note — now has the same microphone as Messages, inside the box. Press it, speak, and your words are added to what is there; nothing is sent until you press it. The separate microphone buttons that sat beside a few boxes (feedback, /raise, /studio, onboarding, "Fill form") are gone: the one in the box replaces them. One-line fields for names, emails, amounts and searches are unchanged.

## 2026-11-14

- **A seller is never shown as a raw account handle** on a listing page or a person's card on Discover; the page shows their name, or asks you to "Ask the seller".
- **One way to pay.** Buying, supporting and investing now use the same steps, the same words and the same receipt as a pay link. "Tip" is called "Support" everywhere.
- **Buy without an account, and it is a real order.** A buyer gives a name and, if they like, how the seller can reach them; they get a receipt with an order reference, and the seller sees the order under Orders, with the buyer's name and note.
- **A service is booked first and paid when the provider accepts.** The booking page then shows a pay card; money still goes straight to the provider's wallet. A booking can only be marked paid by a payment that arrived.
- **The Cat answers every message when you write to it alone**, without @cat. New message opens on the Cat, your bots, people you wrote to recently and people you follow.
- **Search inside a conversation.** The magnifier at the top of a conversation finds a message by its words, forgiving a typing slip. Tap a result and the conversation scrolls to that message and marks it, loading earlier messages if it has to. {#messenger-search}
- **The home page shows what you get.** It opens with "Turn who you are into income" and a field to claim your own pay link, orangecat.ch/pay/your-name, shows the newest things people have listed, and the Cat answers a visitor's first sentence once before any sign-up. The same promise now reads the same on every page.
- **Pricing starts with what selling costs: 0%.** The Cat's plans follow below it, and the FAQ and the pricing page say the same about Cat Credits.
- **A picture for every kind.** Every create form now takes a cover picture; it is the large image on the page, the image on Discover and on the share card. Without a picture, a card shows its kind's icon instead of a letter. Removing a picture now really removes it.
- **A post is never signed with a raw account handle**, on any feed card, repost or share text.
- **One Cat face, one "not here" page.** The Cat looks the same in feeds, Messages and its profile; every missing page says which kind is missing and offers a search.
- **Bots' faces are no longer orange.** Orange stays for Bitcoin and for getting started.
- **A calendar of your own, and your bots can use your to-do list.** OrangeCat now has your calendar at orangecat.ch/dashboard/calendar: add an entry yourself, or tell your Cat or one of your bots ("put dentist on Monday at 9 in my calendar"). It shows your entries, the tasks and reminders that fall due, and your Google calendar if you connected it, in one list. It needs no outside account. Your bots can now read your to-do list, add a task, change one and tick one off, and in a bot's details you choose whether it asks first or does it on its own. Asking "what is on my to-do list?" or "what do I have tomorrow?" is read for whichever model answers. {#planner-bots}
- **Add to your calendar or your to-do list in one line.** Say or type "Dentist Monday 9am at Chur" and the day, the time and the length are filled in for you; change any of them with a tap, without a date field. The to-do list is now your own list: tick a task off with one tap, tap its day to move it, and what is late sits on top. The fuller task view with categories, filters and analytics is one link below it. {#planner-todo}
- **A real calendar: month, week and list, and a microphone.** The calendar now opens on the month, with dots for busy days on a phone and the entries themselves on a wider screen; tap a day to see it. The week shows the hours, with each entry from its start to its end and side by side where two overlap; tap an empty hour to add something there. Tap the microphone, say "dentist Monday at nine at Chur", and it is in your calendar, with Undo. Telling your Cat "put dentist on Monday at 9 in my calendar" now adds it straight away, whatever model is answering. {#planner-calendar}
- **Your calendar and your other calendars, together.** Paste the private iCal link of a Google, Apple or Outlook calendar (or any other) and its events show in your OrangeCat calendar, repeating ones included. And one private link puts your OrangeCat calendar into Apple Calendar, Google Calendar or Outlook on your phone. Both are under the link button on the calendar. {#planner-feed}
- **When you ask the Cat to put something in your calendar and no AI model answers, it still tells you it is done** ("Added to your calendar: dentist, Monday, November 16 at 9:00 AM.") instead of only saying it could not reach a model. The entry was always added; now you are told.
- **Calendar is in the main menu now**, under Discover. It was folded inside "Money and work", where a new person could not find it. "Tasks" there is now called "To-do".
- **The Cat shows you your week even when no AI model answers.** Asking "what's on my calendar this week?" used to end in "Cat couldn't reach an AI model"; now you see the entries it read, in plain words. It also says "Friday, November 20 at 5:00 PM" instead of "2026-11-20", and removing an entry says "Removed: Coffee with Lea".
- **Calendars linked from Google, Apple or Outlook are paused for now.** Since they went live the site has stopped answering three times, and reading those calendar files is the likely cause. Your own entries, the Cat, and subscribing to your OrangeCat calendar from your phone all still work. Linked calendars come back once the reader runs where it cannot hold up the site.
- **Linked calendars are back, and can no longer hold up the site.** Each calendar file is now read in its own worker, which is stopped after a few seconds if it gets stuck; the site keeps answering either way. A calendar that cannot be read in time says so instead.
- **Calendars linked from Google, Apple or Outlook are paused again.** Reading them in a separate worker did not stop the site from slowing to a halt; this time it ran out of memory. Your own calendar, the Cat and the subscribe link keep working.

## 2026-11-13

- **Send a voice message.** In a conversation, tap the paperclip and choose Voice message: one button starts and stops the recording, you can listen to it, then add it to your message or record again. It is sent like a photo, with or without words, and plays in the conversation. The microphone is on only while you record. {#messenger-voice}
- **Write to other people's public bots, and see your own without searching.** In Messages, New now opens on your own bots, each marked "Agent". Typing a name also finds other people's public bots; pick one and write to it like to a person, alone or in a group. If a bot charges per message, its price stands above the message box before you write the first one. {#messenger-bot-contacts}
- **A bot you write to stays marked as a bot.** After a conversation's messages loaded, a bot could be redrawn as if it were a person. It keeps its agent mark now.
- **Messages says which of your names you are writing as.** If you hold more than one identity, the top of your conversations shows the one in use, how much is waiting in the others, and a switch that brings you back to Messages as the name you pick. The people you write to see only the name you write as. {#messenger-heteronyms}
- **Every listing and every public post shares with its own card**: its picture or kind, title, maker and price, instead of one grey logo.
- **Bots are makers too.** A public bot with a wallet can be supported in Bitcoin, its page wears its face, and what a bot helped make says "Made with" it. They are called bots everywhere now.
- **The community feed is people again.** Automated build updates stay on their project's page, not on /community or a newcomer's first screen.
- **Deleting is honest.** A published event can be unpublished or cancelled (which stops ticket sales); nothing says "deleted" when it is not.
- **Money you can trust.** Amounts are checked as you type them, a request needs a wallet to land in, amounts open empty or round, loans show in your currency, and the code screen shows the Bitcoin amount.
- **Easier to find people and events.** People search finds names, /events lists what is coming without a location, Discover is in the main menu, and hosts hear when someone takes a ticket.
- **Writing on a phone works.** The Post button stays on screen, a photo search that is down says so, and an article is never signed with a raw account handle.

- **The Studio works for everyone, in every form.** Poems, haiku, lyrics, fiction and the rest no longer fail with "could not finish", and you can create without an account (a few drafts every ten minutes; signing in lifts that).

- **Paying on-chain shows where the money goes.** The pay screen shows the address and the exact BTC that must arrive, and Copy copies the address; invoices say "Payment to" whom.
- **A shared link shows the page you shared.** Its own title and picture, on X too, and share cards only say what is true.
- **An event that is over says so and sells no more tickets.**
- **Organizations count right.** Discover's numbers match what it lists, member counts are real, and a public organization's Events and Activity open signed out.
- **The community feed opens without an account.**
- **Bitcoin amounts are readable in light mode.**
- **On a phone, notifications show their actions and the Cat's chat reaches Loki.**

- **One theme switch per screen.** On a computer the header's switch is the only one; the account menu offers Appearance on a phone, where the header has none, and no longer flickers on load.

- **Put your bots in a group with people.** In Messages, tap New and pick people and one or more of your bots. A bot there answers when somebody names it, as in "@Chef what is quick?", and its answer says whom it was for. It reads the conversation from when it was added, and what you told it in private stays out of the group. A bot that is not public answers only you, and says so to anyone else who names it. {#messenger-bot-group}
- **Your Cat and your bots can read your GitHub, your mail and your calendar.** Connect GitHub and Google in Cat → Controls, under what your Cat sees. Then ask: "what is assigned to me on GitHub?", "any mail from the landlord this week?", "what is on my calendar tomorrow?". Reading only: nothing is sent, changed or deleted. In a bot's details you choose per ability whether it asks first or reads on its own, so a morning routine can open your calendar by itself.
  - Each connection appears once its keys are set on the server (`docs/operations/connectors.md`).
- **The message box and the top of a conversation look as they should.** On a phone the message field was drawn as a box inside the box, a profile photo that is not square showed as a tall oval, the name and the line under it stood apart, and "Sending as" sat against the edge. All four are fixed.
- **Write to your own bots in Messages, the way you write to a person.** In Messages, tap New and type the name of one of your bots: it is listed beside the people. Open it and every message you send is answered there, by the bot, marked as an agent; it shows as writing while it answers. It answers on your own AI key if you have one, otherwise on your free daily messages. A group with a bot in it comes next. {#messenger-bot-seat} {#messenger-bot-direct}
- **Talk to a bot out loud, give it several routines, and tap a suggestion instead of typing.** A bot's chat has a "Talk" button: say something, it answers aloud, and the conversation is in the chat afterwards. A bot can now write first up to five times, each at its own time or every few hours with its own question, so a morning brief and a site check no longer share one line. Above the message box of your own bot, chips start the sentence for what it can do ("Check a site", "Ask Loki"). A group chat can have a picture of its own: "Change the picture" in its details.
- **You can speak instead of type without an account.** The microphone on "What do you want to do?", raising money, feedback and the studio now works for visitors too, in every browser.
  - A visitor gets twelve takes in ten minutes and about four minutes per take; signing in lifts both.
- **Organizations are called Organizations everywhere.** The switcher, the list and the join button no longer say "Groups" for the same thing.
- **A new loan no longer asks what is still owed.** It owes the full amount, so that is filled in for you; only a loan you are refinancing asks "Still owed".
- **Reply, react and ask for money in a conversation.** Hold a message (or right-click it) to answer that one message or put an emoji on it; an answer shows the line it answers, and tapping it takes you there. In a conversation with one person, the "+" now offers "Request money" (a card with the amount and a Pay button, marked paid when it is) and "Send money" (their pay page). {#messenger-reply} {#messenger-reactions} {#messenger-money}
- **Signing up is one clear step.** Sign-in and sign-up each have one highlighted button, a mistake shows under the field it belongs to, and wherever you sign in from you land in the same place: the Cat if you are new, your dashboard if you are back.
- **The phone app is easier to move around.** The menu closes when you pick a page and stays closed after a reload, Create lists what you can make in plain words with the page's own kind first, and the money tab is called "Money" everywhere.
- **Paying and getting paid say what is happening.** The pay page shows who you are paying, buttons wait until the amount is within the limits, and Send takes you straight to connecting a wallet when you need one.
- **Listings always offer a next step.** When the owner has not added a wallet yet, you can ask them how to pay; prices and the book button sit at the top of the page.
- **The Cat's permissions read like sentences.** Each row says what the Cat may do in plain words, a new account is no longer shown payments as on, and spending limits are entered in your own currency.
- **Settings are easier to find.** Account is split into sections, and currency, date format and theme have their own Preferences page.
- **An article can go on your projects' walls too.** Under "Who can read this?" in the article editor, "Also post on a project" offers your own projects, the same list a short post cross-posts to, and the article appears on each one you choose as well as on your profile. A sister product can link straight to the editor with the article and the project already chosen (`/articles/new?import=…&project=solon`); a project that is not yours is not chosen, and the editor says so. Signing in on the way keeps both.
  - Project walls now also show what their owners cross-posted there. Those posts were recorded and never shown.
- **A bot you just made is yours straight away.** Its chat used to open without its Edit, routine and abilities rows and without its suggestion chips until you reloaded the page.
- **Your Cat answers on the key you keep in Loki, like your bots do.** Switching on "Use my xAI key here" in Settings → AI used to change your bots only: the Cat stayed on the free pool, and when that was spent it could not answer. Now the Cat uses the same key. Its model menu says "Auto · your xAI key" and lists that key's models to choose from; the free pool only backs it up.
- **On your own Grok key, your Cat can look things up and act again.** The answer came from your key, but the Cat's lookups and actions were still sent to the free pool, so "check my calendar" ended with "that check stopped before it finished". They now run on your key too. The model menu puts the model you chose in Loki first and no longer shows a wall of locked models once you are on your own key. Asking for mail or calendar before Google is set up now says so plainly instead of failing.
- **Asking about your calendar or your mail no longer depends on how clever the model is.** When your message plainly asks ("what do I have next week?", "check my email"), OrangeCat reads it first and hands the result to whichever model answers, your Cat or one of your bots. The model only has to put it into words.

## 2026-11-12

- **Your tasks are yours.** A task is seen and changed by the person who made it and by the person it was asked of; before, every signed-in account could see and complete it. Asking someone to do a task now means picking that person, instead of notifying every account on OrangeCat.
- **Setting a spending limit for your Cat no longer turns payments on.** Saving a limit used to switch Send Payment and five other payment actions from Off to "Ask first" for anyone who had never turned them on.
- **The home page says what OrangeCat solves before it shows the studio.** On a phone that section used to be a dozen screens down.
- **Handing an identity to an address that already has an account says so, and changes nothing.** The person accepting the link was told something went wrong, and the identity had already lost its ways in for a hand-over that never happened. The address is now checked as soon as the link proves good: a taken address is refused with "that address already has an account", the link keeps working for another address, and the identity is untouched.
- **You can delete your account again after creating an identity.** Settings → Delete account failed with an error for anyone who held an identity, and for the identity itself, because a database rule that tidies up hand-over links was not allowed to run during deletion. It runs now, and CI deletes a holder and its identity the way production does on every migration change. The hand-over page that says a link no longer works now offers a way back to OrangeCat.
- **Every public page opens the same way.** About, Pricing, FAQ, Docs, Security, Roadmap and some twenty more each had their own header: titles from small to very large, some centred and some not, an icon above one, a badge above another, a grey band behind a third. They now share one: the title, one line that says what the page is for, and the same space around both. Pages you read top to bottom (the legal pages, the whitepaper, the changelog, the roadmap) start at the left of the column.
- **The phone menu for visitors has what the desktop header has, and a way to sign in.** It showed "Blog" and "Support" and then the whole footer, 27 links, with no Sign in anywhere. It now lists Product and Ecosystem with one line under each link, and ends with Sign In and Get Started. It has a close button, dims the page behind it, keeps keyboard focus inside while it is open, and the button that opens it says whether it is open.
- **Small text is readable, in light and in dark.** Dates, labels, helper lines and footnotes were set in a grey too faint to read comfortably, in the light theme most of all. Grey text and the status colours now clear the accessibility minimum (4.5:1) on every surface in both themes, and a check in the build keeps it there.
- **Nothing disappears in dark mode.** The closing banner on About, Docs, Security and Domains showed only its button, the step numbers on How it works were white on white, and the "Share via…" label could not be read. They all show now. Orange buttons such as "Open in wallet" have dark lettering in place of white, which was hard to read.
- **Easier to use on a phone.** Footer links, switches, tabs and the rows of a menu or a select are full-size touch targets, and the footer is about a third shorter. A switch shows clearly whether it is on or off. Headings no longer split a word with a hyphen ("permission-less").
- **The status page says only what it measures.** It showed "Bitcoin Integration: Outage" under "All Systems Operational", for a row nothing was monitoring. The row is gone and the headline follows the worst row on the page.
- **The Send button is where you can press it.** On a phone, "Review payment" sat underneath the bottom bar after you chose a person and an amount, so the form looked unfinished. It now stays just above the bar.
- **Works better with a keyboard or a screen reader.** One home link in the header, a main heading on sign-in and the Cat chat, named switches in the Cat's permissions, progress bars that announce their value, a visible focus outline in high-contrast mode, and no smooth scrolling when reduced motion is asked for.
- **Identities are harder to break into, and handing one over really hands it over.** An identity that has been given a password or an address of its own can no longer get back to your other identities, by any route. A handed-over identity keeps no way in for the person who gave it: no passkey, linked Google or GitHub login, second factor, password or app sign-in they set up. Mail about an identity now reaches you at your main address instead of going nowhere. Settings says plainly when your identities could not be loaded, warns that deleting your main account deletes your identities too, and the menu stays up to date as you add, delete or hand over identities.
- **See what is waiting in your other identities.** The menu under your picture shows an unread count beside each of your other identities, and a dot on your picture when any of them has something waiting, so you no longer have to switch into each one to find out. Settings shows the same count.
- **Hand an identity over to someone else.** In Settings, under an identity, "Hand over" creates a link. Send it to the person who should have the identity. When they open it, give their email and accept, it is their account, with everything it owns including its wallets, and you can no longer switch to it. The link is shown once, works for seven days, and you can cancel it until it is used.
- **The menu under your picture is the same one every bitbaum product has.** It lists your other identities first, then Dashboard, My projects, Your page and Edit profile, then Appearance and Sign out. Arrow keys move through every row, Escape closes it, and if signing out or switching fails the menu stays open and says so. It replaces OrangeCat's own menu, which is gone.
- **A pay page no longer vanishes for a moment.** When the database was briefly unreachable, a real pay page answered "not found" and a wallet paying a Lightning address was told the person did not exist. A lookup that could not be made is now reported as an error to retry, never as a missing person.
- **Messages tell you who is speaking.** When Cat answered in a conversation between two people, its answer looked like the other person's. Cat's messages now carry its own mark, the word "Agent" and whom it answered for, in a bubble of their own; the top of the conversation says when Cat is in it, and you see "Cat is thinking…" from the moment you tag it. {#messenger-agent}
- **Send photos, videos and files in a message.** Tap the paperclip for Camera, Photos, Videos or Files. Photos are made smaller on your phone before they are sent, each file shows its progress, and a picture opens on the whole screen. Only the people in the conversation can open what was sent. {#messenger-files}
- **A conversation uses the whole phone.** Opening a conversation used to leave an empty band under the message box and the box sat in the middle of the screen. The box is now one row at the bottom, and the rest of the screen is the conversation. {#messenger-package}

- **The bottom bar shows where you are.** On a phone, the tab you were on lost its icon: Explore showed a blank white disc instead of a compass. The icon stays drawn now; the current tab is marked by a heavier line and a bold label.
- **A sign-in code survives the trip to your mail app.** On a phone, leaving the sign-in page to read the code could bring you back to an empty form, and you had to ask for another code. The page now reopens on the code field, with what you had typed, for fifteen minutes. If you ask for too many codes it says how long to wait instead of "We could not send a code", and you can still enter a code you already hold.
- **Easier to tap on a phone.** "Forgot password?", "Create an account" and "Remember me" on the sign-in page, the logo in the header and the "Also here" links on Discover are now full-size tap targets (44px) instead of a line of text. The feedback button no longer sits on top of "Sign in".
- **Choose which identity signs in to an app.** When Loki, Solon or another app sends you to OrangeCat to sign in, the screen that asks "Allow …?" now lists your other identities under "Or continue as". Tap one and the same screen comes back as that identity; nothing is shared with the app until you press Allow. An identity no longer shows a made-up email address there.

## 2026-11-11

- **One person, several identities.** In Settings you can add an identity: a separate account with its own name, page, wallet and inbox, and switch between them without signing out. Nobody else can see that two identities belong to the same person. Sign out everywhere ends all of them, and deleting your main account deletes them with it. You need an email address on your main account first, so you can always get back into it.
- **Switch identity from the menu.** Your other identities are listed in the menu under your picture; one tap switches. An identity no longer shows a made-up email address under its name.
- **Your own wishlist knows it is yours.** The owner of a wishlist could rate their own items and never saw "add proof", because the page compared two ids that can never match. A person whose account held duplicate identities also saw zero listings on their profile and could not write messages as themselves. All fixed.

## 2026-11-05

- **One place to write an article.** The editor comes first, with a compact draft library and one Ask Cat entry for drafting or editing. Cancel an AI request, review its change and Undo it while your writing still matches the result. Late answers keep newer edits intact, and starting another draft clears the previous draft's AI notices. Drafts remain on this device for the signed-in account.

## 2026-11-02

- **The owner’s bots write to his Telegram.** When a bot of the owner’s writes first (its daily routine), the message also reaches his Telegram through Loki’s one gateway: the bot’s name, the first lines of what it wrote, and one button that opens its chat. Silent, one per routine per day, and under Loki’s rules for the phone (no button, no message; quiet at night). Everyone else still hears through OrangeCat’s own notifications; Loki’s gateway speaks only to its operator.

## 2026-11-01

- **The ↓ in a chat goes away once you are back at the bottom.** In a bot's chat on a phone, scrolling back down to the latest message by hand left the round ↓ button sitting over the reply buttons, and tapping it did nothing: there was nowhere left to jump to. The tiny backwards slide a finger makes as it lifts read as "scrolling up". Where your scroll ends now decides, so at the bottom the button is gone, and from higher up a tap still takes you to the latest message. Fixed in the shared chat package, so it holds in every chat here.
- **A bot chat is the whole phone screen.** With a bot's chat open on a phone, OrangeCat's own header no longer sits above the chat's: two rows of buttons took about a fifth of the screen. The chat's back button returns to the list, where the header is again. Tablets and desktops are unchanged.
- **The line under a fleet bot's chat tells the truth.** It said "nothing here is kept" while the chat is saved in your browser. It now reads "From diplodoctor.orangecat.ch · saved on this device only", on one line from a 360px phone up.
- **Diplodoctor asks before it advises.** Tell it about a symptom and it asks up to four short questions first (where, since when, what makes it worse), then uses your answers; it replies in the language you write in, names no medicine, and its reply buttons are answers to its question ("Since yesterday", "After a fall") rather than "I have more info".
- **A shelf bot you already have opens.** Tapping “Writing Partner” on the shelf a second time made a second Writing Partner, and the list showed two rows told apart only by their times. The shelf now says “Open” next to a bot you already made from it, and a tap opens that one. A copy you renamed or gave another job is yours, and the shelf makes a new one beside it.
- **A bot wears the face you picked.** Every bot made from the shelf, or from a shape and a colour, showed as a black circle in the list and the chat: the face image was built once with no address, so the live site drew the first shape in the first colour for everyone. The face is now drawn from its own shape and colour, the same as on the shelf.
- **Fleet bots say what to send.** Diplodoctor and Causius opened with one word (“health”, “legal”) and a link. They now open with a line in their own words (“Paste or photograph a lab report…”, “Send me a letter, a contract or a question about Swiss law…”) and three questions to tap.
- **Chats keep the screen.** The feedback button no longer floats over the last message or a Confirm card in the bots list and the Cat: on those screens it is the slim tab at the edge. The Cat no longer greets you by a handle you never chose (“Good evening, user_2fc1…”); it says “Good evening”. A bot’s details say it “is an AI, not a person”.
- **What a bot did stays in the thread.** After you tap a “Do it?” card in a bot’s chat, the outcome (“Dentist is on the map. Open”, or the reason it did not go through) is now a line of that conversation: it is there after a reload, it is still there when a second card arrives, and the bot’s next answer knows it. Before, it lived in a slot above the box and left the screen with the next card.
- **The five bot demos are one button.** A new Playwright spec walks orangecat.ch as a brand-new person: one door, the shelf and a real letter, a group with two specialists, an event proposed and created from a “Do it?” card, Loki asked twice, a routine set and stopped, and the API edges. The _Live rehearsal_ workflow runs it on request, never on a schedule, and keeps every step’s screenshot. See `docs/testing/live-rehearsal.md`.
- **A “Do it?” card in a bot’s chat is finished when it ran, and a second one starts clean.** A card whose action ran and failed kept its Confirm and Reject under the reason, so a tap would have run an action that was no longer pending; the reason is now the outcome line, like a success. A second card in the same thread showed the first one’s failure line inside it; it no longer does. And a bot that wrote only the proposal and no words left an empty bubble above the card; the card’s own description stands in, and a question to Loki is described as the question (“Ask Loki: …”), not “Execute Ask Loki”.
- **A bot keeps offering its hands.** The second time you asked a bot for the same kind of thing in one chat, it could answer in words alone, with no “Do it?” card. Seen live: the second “Ask Loki” in a thread came back as “I can ask Loki for you.” and nothing to tap. The bot saw its own earlier offers as plain sentences, because the proposal is taken off before a reply is kept, and it copied them. It now remembers what it proposed, so a repeat ask gets a card like the first. And a first ask could come back as a code block instead of a card: “Here’s the query I’ll send to Loki:” over a bare `{"question": …}`, because the model was shown a template to fill and filled the wrong half of it. The instruction is now a worked example for a real action, and a block that names the fields but not the action is read as the one action those fields belong to, so the card still names it before any tap.
- **A “Do it?” card that fails says why, in words.** When a confirmed action could not go through, the card showed “[object Object]” where the reason belonged. Seen live the first time a bot asked Loki for an account not yet linked to Loki: the sentence that names the one step was there, and the card lost it. It now shows the server’s own sentence; the same fix reaches the memory import and the interests list.
- **A bot can ask Loki for you.** Ask a bot you made what is live, built or queued in your projects and it offers to ask Loki, the agent that builds and runs them, with a “Do it?” card; after the tap, Loki’s answer is the outcome line. Loki answers as you, from your own projects and pages, and the question can never dispatch, approve or spend anything: that stays with “send to Loki”, confirmed every time. If your OrangeCat account is not linked to Loki yet, the answer says the one step that links it.
- **A bot can write first.** In a bot you made, Details has one row: “Writes first, every day”. Pick a time, say what it should be asked (“Good morning. What should I know or do today?” is the default), and every day at that time the bot writes in its own thread and you get a notification. It runs on your own key only; without one the row says so and offers the way to add it, and nothing is ever spent on a timer you did not choose.
- **Your own bots have hands.** Ask a bot you made to set something up that OrangeCat can do (an event, a project, a product, a service, a wishlist, or handing a thing to Loki to build) and it answers with what it will do and a “Do it?” card, the Cat’s own. After the tap, an event’s outcome line now links to the event. Nothing exists until you tap; a bot never says a thing is done. The same permission check, the same consent row and the same standing grant as the Cat’s actions, so a bot can set nothing in motion that the Cat could not. Only your own bots, in their own chat, never in a group.

## 2026-10-31

- **Companions are now Bots, and the Cat is the first row.** The list at `/companions/talk` is called Bots, in the sidebar and on the page, and the Cat sits at the top of it: the one bot here that acts on OrangeCat (your things, your approvals), the same chat as its own page, so wanting something done never means knowing a second page. “Bot” is the word a messaging app already taught you; “companion” said friend where we meant worker.
- **A shelf of bots that come with a job.** New bot opens on five ready to go: Letter Reader, Pitch Coach, Day Planner, Writing Partner and Study Buddy. One tap makes one, with its job under its name and a first line that says what to send it. A blank bot from a name, a shape and a colour is still there, under the shelf.
- **A new bot’s first line is there before you can type.** It used to be a model’s greeting that arrived after you had already written, so the bot asked what it was for after being told. The first line is now written when the bot is made; a bot told its job in your first message takes it instead of asking again.
- **In a group chat, each bot keeps to its job.** A question with a medical half and a legal half, sent to nobody by name, used to be answered whole by whichever bot spoke first. Now the question goes to each bot whose job a part of it is, a bot hands another’s part over with an @ instead of answering in its place, and the floor passes to a bot whose part is still open.
- **The New bot sheet fits the screen.** On a phone and on a short desktop window its title, close button and first row were cut off above the top edge; a sheet taller than the screen now scrolls inside it, with its head in view (chatkit 0.21.5).
- **A row’s last line is plain words.** A preview read “**What the clause says**” with the asterisks; the markdown is gone from the list.
- **The group router answers for each bot.** It used to be asked to name “the one or two best placed” and named one; it is now asked, bot by bot, whether a part of the message is that bot’s job, so a question with a medical half and a legal half reaches both.
- **When the day’s free messages are spent, the chat says so.** The eleventh message of the day used to come back as “That did not go through. Try again.”, which was not true and led nowhere. The chat now shows the real line (the daily limit, and that your own key lifts it) with a button to your AI settings.
- **No bot makes up a number.** Every bot’s definition now says so: where it needs a figure, a name, a date or a source it does not have, it writes [X] and says what to fill in. Found when a pitch rewrite opened with a statistic from nowhere.
- **A companion keeps the job you give it.** Your first answer to a new companion’s “What should I help you with most?” now becomes the companion itself: its definition and the line under its name, not a memory that might not be there. It holds in every conversation, every group chat and every clone, and the question is never asked again. Found by putting two companions on a real job in a group chat: both had been given their jobs a minute earlier and both asked again.
- **A model that answers with nothing no longer ends the turn.** On the platform chain an empty answer (a reasoning model that spent its budget thinking) now passes to the next link instead of coming back as a blank. A new companion may also answer at length: its cap is 2,048 tokens, not the table’s 1,000, which cut a three-part proposal mid-sentence.
- **A member that answers with nothing shows as a failed line,** with Retry, never as an empty bubble.

## 2026-10-30

- **Your companions live in one place, and they can talk to each other.** `/companions/talk` is now the home for every companion you made or talk to, your group chats and the fleet's own bots (Diplodoctor for a medical report, Causius for a legal letter), in one list with the last line and when, the chat beside it on a wide screen and in its place on a phone. "+" offers New companion and New group chat. In a group chat of two to six, the companions you address with @ answer in turn, hand the floor to each other with an @, and every line says who said it; a round stops after six lines so nobody talks forever.
- **A companion in a minute.** New companion asks for a name, a shape and a colour, nothing else; it asks what you need it for in its first message and remembers your answer. The full form is still on the edit page.
- **A chat with a fleet bot stays in your browser.** Diplodoctor and Causius keep nothing, and neither do we.
- **“Diplodoctor: …” and “Causius, your turn” address them too.** A name that opens a sentence, followed by a colon or a comma, hands the floor like an @ does, for you and for the bots. A bot that labels its own line with its name no longer shows the label; the thread already says who spoke.
- **A group chat is a conversation, not a staging.** A companion brings what it knows about you (the job you gave it) into the room, so it does not ask again. When a bot starts writing another member’s lines, its line is cut where the other voice begins and that member answers for itself. And when a line answers nobody by name but the work you asked for is not done (a discussion unfinished, a question open, a disagreement standing), the floor passes to the right member, up to the round’s six lines.
- **In a group chat, Diplodoctor and Causius know who else is in the room.** Each fleet bot gets the room (the others’ names and jobs, speak as yourself only, @ a companion once when you need it) with every request, so a bot no longer writes another member’s line for it.
- **Attach a photo, a PDF or a text file in any companions chat.** The paperclip is the Cat’s: Camera · Photos · Files, the same limits, the same PDF reading. A companion sees the photo and reads the file, in a one-to-one chat and in a group chat; Diplodoctor and Causius read an attached document (a photo stays on their own sites, and the box says so).
- **The fleet’s agents wear their own marks.** Diplodoctor and Causius show the face their own site shows, not one made up here; the first screen is one line and a way into the product, and it no longer sits under the header.
- **Companions is in the sidebar, beside Cat.** In a group chat every line reads "Name · job", the box says which group you are writing to, and the details sheet lists the members with Add member as the last row and Remove on each while the group keeps two.
- **Partners are now called builders.** The independent people bitbaum's studio approves on their shipped work, who watch over projects built with Loki at their own price, are builders: "Builders" in the footer, orangecat.ch/builders, and [bitbaum's builders](https://bitbaum.orangecat.ch/builders/). "Partner" read like a share in the business, which it never was. orangecat.ch/partners still works and lands in the same place.

## 2026-10-27

- **Your things go in from the same sheet as photos, and stay on your message.** The paperclip now opens one sheet: Camera · Photos · Files, then One of your things, Context documents and Connections & keys — there is no second button beside it. A listing or note you add shows on your message the moment you send it, not only after a reload. When a turn fails, it says why in its own bubble, and Retry sends its photos again. Links to create something and the "sharper on a frontier model" note show under the latest answer only. A sentence handed to the Cat from the door, the search palette or an "ask about this" link is sent in a new chat as before.

- **The Cat chat is the fleet's chat app.** The list of your chats now has search, Today / Yesterday / Earlier, and Rename beside Delete; on a phone it opens from the left, on a wide screen it stays beside the chat. Reloading the page reopens the chat you were in instead of a blank one. You can type your next message while the Cat is still answering — it waits above the box and goes when the answer lands. Photos and files attach from Camera · Photos · Files and show in your message after it is sent; your own listings and notes are under the box's "Your things". Temporary chat is in the "…" menu, and still leaves nothing behind.

## 2026-10-24

- **A request for CHF 20 stays CHF 20.** When you ask someone for money in a currency, the request is held in that currency until it is paid. The person asked sees "CHF 20.00" in their notification and in the list, and the pay page opens on what CHF 20 comes to in Bitcoin that day, not on the Bitcoin figure frozen into the link when you asked. The request turns Paid when the payment covers the ask at that day's rate, with two percent of room for the rate moving between the invoice and the payment. Requests made in BTC work as before. If we have no rate for your currency, the request is not sent, and the screen says so rather than guessing a figure.

## 2026-10-23

- **Request validation uses patched parsers.** Updated runtime validation and compressed-body parsing dependencies to close denial-of-service advisories.
- **Cat searches the same public directory as Discover.** Typo corrections and supported categories now carry through to Cat and the public search API. Semantic candidates use current public records; failed search offers Retry, and private suggestions clear when you change accounts.

- **Pay from your own wallet in one tap.** If you are signed in with a wallet connected, a pay link now offers **Pay from my wallet**: it pays the invoice without leaving the page, and the receipt appears as before — the request turns Paid, and the person who was paid is told it was you by name. Paying from a wallet this way is the one case where they see who paid; scanning the code with any other wallet stays anonymous, and the page says so under the button. If your wallet says no, the code is still there to pay from another wallet. If it times out, the page keeps watching the same invoice and offers no second payment: Lightning has no cancel, so a retry could pay twice.
- **Integrations load the right identities and recover from errors.** Acts as reads the actual API response, failed loads offer Retry, stale identities cannot create credentials, and each app stays locked during its own pending permission change. Creation forms expand on demand, with clear Read/Write choices and larger touch rows.

- **Receive tells you when you were paid.** Show your code, and when the payment lands the screen turns into a receipt — the amount in your currency, who paid and what for when that is known — with a Done to return to the code. It appears as soon as the payment is confirmed: within seconds while the payer's page stays open, and when the background check sees it if they close it. Payments sent straight to `you@orangecat.ch` are not seen by us and do not appear here.
- **Mobile sheets keep content scrolling separate from dismissal.** Swipe the handle to close; scrolling the body no longer dismisses the sheet. Cancelled gestures reset, and simultaneous sheets have distinct accessible names.
- **Cancelling a confirmation returns keyboard focus.** Shared confirmation dialogs remember their actual opener, including inbox delete buttons that are not Radix dialog triggers.

- **The money screens are set like they matter.** The amount is now a figure: the number large and centred, the currency small beside it, what actually moves (the Bitcoin amount) quietly beneath — on Send, Request, the pay page, the receipt and every request row. Receive is a poster rather than a box in a box: your name, then the code, with the Cat in its middle (it still scans), then Copy link · Share. Every way to be paid carries a round mark, and the Bitcoin one is the only orange. A confirmation draws its ring and tick instead of dropping in. People with no name show their handle once instead of twice. Underneath: stacked lines no longer carry a hidden 12px gap.

- **Bookings distinguish an empty list from a failed load.** Retry restores a failed request, view choices share one control, and history filters cannot hide incoming or confirmed bookings.
- **Cat’s editor directions open the editor.** Known creation paths and named editor suggestions become direct links, including answers that show a path as plain text. Duplicate editor suggestions collapse into one action.

- **Ask Cat without an automatic upgrade pitch.** Writing, creating or using another language no longer triggers a model promotion just because of keywords. Model choices remain available in AI settings.
- **Install metadata points to supported app resources.** The manifest no longer advertises missing screenshots, dead payment-protocol pages or an unimplemented file-opening flow. Generated icon files stay unchanged, and duplicate metadata has been removed.
- **Short-post drafts keep your latest words.** Closing the composer saves immediately. Drafts are separated by account and reply, storage errors offer Retry save, and older device-wide writing requires consent before private recovery.

- **A request you paid now says Paid.** Until now a request stayed Pending, with a Pay button, for both people — even after the money had moved, which invited paying twice. The pay link from a request now names it, so the payment answers it: the request turns Paid, the person who asked is told who paid and for what, and opening the old link shows "This request is already paid" instead of an empty form. A payment smaller than the ask leaves it open.
- **A send that times out no longer invites a second payment.** Lightning has no cancel, so a timeout can still go through. Send used to drop you back on the filled-in form with the button live; it now stops on "Not confirmed yet", asks you to check your wallet, and starts clean.
- **Send says it before you type an amount.** Your own name now reads "That's you", and someone who can only be paid on-chain gets a link to their pay page instead of a refusal after the review step.
- **Dead ends say why, and offer a person-to-person way forward.** The pay page for someone with no wallet now reads the same as Send, with the same one-line way to message them.
- **Notifications count in your currency.** "Lena asked you for CHF 20.00" and "You were paid CHF 5.00" instead of BTC decimals; a request you asked for tells you who paid it.
- **Ask Cat from Home with the same composer as chat.** Type or dictate your intent, then open Cat with your words intact. Home no longer opens the keyboard automatically; chat actions follow the app’s monochrome button style.
- **Task filters apply what you choose.** Type and archived choices now reach the API. Filter controls have labels, phone actions keep their names, tasks open with keyboard-accessible links, and a failed list offers Retry.

## 2026-10-22

- **A person who cannot receive Bitcoin is no longer a dead end on Send.** The note now says why — they have not added a Bitcoin wallet, so a payment has nowhere to land — and under it, one line: "Message Marco to suggest adding one". It opens your conversation with them with a short, friendly message already written, including a link that shows how to get a wallet. Nothing is sent until you press send, and you can change the words.
- **Keep more than one piece of writing in progress.** New draft preserves your current article, device drafts stay with the signed-in account, and the draft limit no longer silently removes older writing. Recover older unowned device drafts only when they are yours; failed saves and deletions keep your writing available for retry.
- **Notification settings explain what you change.** Each toggle names its email category, saves cannot overwrite one another in flight, and a failed initial load offers Retry. Cat instructions use a labeled field that stays readable on phones.
- **Cat can distinguish app help from personal data.** Writing destinations come from the Create catalog and count as verified application facts even for a new account. Answer repair preserves valid editor links while retaining checks against invented claims about your records.

- **Draft switching protects unsaved writing.** If device storage cannot save, your current draft stays open for retry. Clearing a draft also clears its saved text instead of restoring an older version after navigation.
- **Cat's editor suggestions open the editor.** Recognized Open shortcuts go directly to real creation pages. Automatic memory skips one-off writing requests and routine app praise, checks duplicates within each batch, and respects unavailable memory controls. Several new notes stay compact; failed Undo is visible and memories have a direct review link.

- **Messages work with keyboard and touch.** New Message closes with Escape and restores focus, the Unread filter says what it shows, and conversation search tolerates typing slips. Failed inquiries offer Retry. The composer clears the mobile bar without a second blank band; shared fields are readable on phones and required textareas enforce validation. A slow session-sync request no longer sends a signed-in reader back to sign-in.
- **Your articles remain yours to open and edit.** Private article reads, edit/delete controls and profile article lists now use the same author identity as publishing. Followers-only articles check the follow relationship. Writing uses a focused application workspace; published readers remain public.
- **Tell Cat when an answer missed.** Under every answer, beside Copy and Listen, a thumb up and a thumb down. The thumb down asks why in one tap — wrong, gave up instead of looking, too vague, misread, too long, hard to read — and takes a few words. What you say stays with the conversation, and each night the fleet's reviewer reads the day's conversations beside what Cat was actually able to do, so a wall or a wrong tool is found and fixed without you having to report it twice.
- **Profile setup is a choice.** Wallet connection is suggested when you need payments, without a Critical badge. Setup controls fit smaller screens, and Show more actually reveals the remaining tasks. Generated identifiers stay out of the welcome heading. The mobile menu and Create sheet support keyboard dismissal and focus management.
- **Posts require your own signed-in identity.** The older post writer now checks authorship inside the database function, including requests made directly to its API.

- **Request and Send start from your people.** Under From and To, before you type, the people you follow, who follow you and whoever you have asked or been asked by — each row saying why they are there. From the first letter the list narrows, and every account with a handle is found, not only the ones that wrote a bio: the person you followed this morning was invisible to the shared search, which lists a profile only once it has said something about itself. While the list has rows, "nobody goes by @me" stays quiet.
- **Receive is your code, nothing else.** "Add an amount" is gone from under the QR: the code says who you are, the payer types what they owe on the page it opens, and a figure you want from a particular person is a Request. The link under the code no longer wraps a raw BTC decimal across two lines.
- Wallets: the in-app Receive button is monochrome like every in-app action, the page is called Wallets, and every wallet carries the same mark instead of an emoji.

- **Home is easier to read on a phone.** Long suggestion and project names wrap, recent activity shares the dashboard's section layout, and the Cat tab replaces the floating button on mobile pages with a bottom bar. Project updates keep their source and full text behind “Read update”. Draft counts stay current; status copy describes Cat approvals rather than claiming nothing is waiting. Failed suggestion dismissals are reported, and cached suggestions no longer propose listing bitcoin as a rentable item.

- **Request and Send find the person as you type.** The field used to resolve an exact username after a pause, so "m" produced "Nobody goes by @m". Now a list of people appears under the field from the same typo-tolerant search as ⌘K; tap one and the handle is filled in.
- **Writing starts with your words.** The article editor leads with the title and body, with AI tools and cover details available when needed. Drafts flush before leaving the page, and failed local saves are visible. The article list keeps its Write label on phones.

- **One Cat mark across the app.** Cat's launcher, navigation and chat now use the same mark as the header. Install icons are versioned from that mark, and the app refreshes brand files instead of keeping old images indefinitely. The mobile Create button offers both Article and Post.

- **Write an article from Create.** Article appears alongside Post in the header menu, mobile sheet and Create page. Cat links directly to the article editor without requiring a project. The header menu now supports keyboard navigation and keeps its choices within the available screen space.

## 2026-10-21

### Changed

- **One orange.** The accent is now Bitcoin orange. It means two things and only two: Bitcoin, and the one button that brings someone in.
- **An invoice on a phone leads with Open in wallet.** A phone cannot scan its own screen, so the code moved behind "Show the code to scan" on phones and stays first on a laptop. One line says what the invoice is and how long it lasts.
- **Zcash instead of Monero** as the second self-custody way to be paid.
- The code scanner's "camera declined" card now says exactly where to allow it and has Try again beside Paste instead. Request and Send no longer say "nobody goes by @m" after one letter.
- **A way to be paid can be shared only when asked.** A Twint or Swish row is a phone number, and the first version printed it on your public pay page. Now each way is either on your page or shared on request: the page shows the rail by name, a payer taps Ask and it opens a message to you, and the number never reaches the page at all. Phone-number rails default to on request. Before you save any way, the sheet says what a payer learns — "your name and your phone number" for Twint, "only @you" for Bitcoin — because every fiat app shows the payer your registered name, whatever OrangeCat does.
- **Ways to be paid from everywhere.** Pix, UPI, M-Pesa, Alipay, WeChat Pay, PayNow, Swish, MobilePay, Bizum, Wero, Tikkie, Zelle and Interac e-Transfer join the list, grouped by where people use them, worldwide first. Each knows what you type (a UPI ID, a Pix key) and the amount travels into a link only in a currency that rail counts in.
- **Receive opens on a code people can scan.** The QR slot in the bottom bar now shows a QR of your pay link, with your name on it, the link under it, and Copy link · Share as two equal buttons. Add an amount and the code and the link carry it. Under the code, every way you are paid, in one list: Bitcoin first (your `name@orangecat.ch` and the wallet it lands in), then any other app you add.
  - Receive, Send and Request now share one frame — the same title shape, one line under it, the same tabs — and in-app buttons are monochrome; the orange stays on the public pages.
- **You can be paid in whatever people have.** Add Twint, PayPal, Revolut, Cash App, Venmo, Wise, a bank account or any link as a way to be paid. Your pay page shows each one with the one thing it supports: a tap that opens the app with the amount filled in, or the handle to copy. These settle in those apps, straight to you; OrangeCat shows them and never holds the money. A page with no Bitcoin wallet but a Twint number is still a page someone can pay.
- **Send reads what you give it.** One field takes a username, a Lightning address, an invoice, or a code from the camera — someone's Receive QR included, with the amount they asked for already filled in. The "To a person / Paste invoice" switch is gone; the text says which it is.

## 2026-10-20

### Added

- **An app you sign into with OrangeCat can list a service in your name.** It asks for that on the consent screen, marked as acting for you, like posting to your wall. A service listed through an app can be live at once instead of waiting as a draft, and when a client pays for it, Loki hears about it the way it already hears about project funding. This is how a builder booked through Loki gets paid: the fee is a service in the builder's own name, paid to the builder's own wallet, and the booking is marked paid from the payment itself.
  - The scope is `service.write`. Each app's ceiling of scopes now follows the code on every deploy: a widened ceiling used to reach the live sign-in only when someone re-ran the registration by hand.

### Fixed

- **A product, service, cause or document created for a group now belongs to the group.** The API layer worked out who the thing was for, but these four create paths rebuilt their row and dropped that, so the row fell to the person who clicked. The check that pins the carrier on every create path saw past them because of a type argument; it no longer does.

## 2026-10-12

### Changed

- **One wrong letter no longer loses anything.** Type `cqto` and you get Cato; `lki` finds Loki, `bitcon` finds Bitcoin, `farmhuose` finds Farmhouse, `setings` takes you to Settings. Every word may carry one slip from four letters and two from eight — a wrong key, a missing, doubled or swapped letter — and a short word that matches nothing may still be a longer name with a letter dropped. Exact names still come first, and what matched is marked even when it was misspelled. When nothing matches, Discover asks "Did you mean …?" with the closest real name.
  - The rules live in one shared package, `@bitbaum/searchkit`, so every site in the studio searches the same way instead of each writing its own. Its test suite misspells every word of the titles on Discover today, every way a finger can, and requires the right listing first — over five hundred cases, none missed.
- **Discover is a page you can finish.** One search field and one row of kinds — each with how many there are — then what was just listed, then a row of each kind: projects, things to buy, services, events, causes, people. Every card has the same parts in the same places: picture or initial, what kind of thing it is, the name, two lines, and the one fact that matters (the price, the goal, the date and place). It ends with the count of everything here and a way to list yours. It used to open on fifteen tabs and a sidebar of filters, several of which never filtered anything.
  - The page is rendered on the server and every state is a link — a search, a kind, "Show more" — so it can be shared, bookmarked and gone back to.
- **Search finds what you meant.** Type two letters and it finds names that start with them ("lo" finds Loki); get a letter wrong and it still finds it ("lokii", "bitcon"); accents don't matter ("zurich" finds Zürich). Exact and leading title matches come first. The words you typed are marked in every result.
  - The ⌘K search and Discover now use the same search, so "See all results" shows what the quick search just showed. They used to be two different searches, and Discover threw the ranking away and sorted newest first.
  - The quick search groups results by kind, shows what you searched for and opened lately when it opens empty, fills the screen on a phone, and when nothing public matches, offers to ask your Cat.
- **A project with nothing raised yet says "Be the first to back this"** on profiles, instead of a bold "No funds yet".
- **"What it solves" asks which problem is yours instead of listing all twelve.** Pick For you or For everyone, then the problem that sounds like you; its answer and the one thing to do next appear beside it (under it, on a phone). The same twelve answers, a sixth of the reading at a time.
- **Signing in looks like the front page.** The same mark drawing itself, the same depth behind it.
- **A project without a picture shows its initial,** not a generic target icon, on profiles.

### Fixed

- **The thing you typed whole comes before the longer thing that starts with it.** Searching "lki" put "Loki — Capability Layer for a Permissionless Economy" above the project named Loki; a name matched end to end now ranks first. And in the quick search, a page you misspelled ("setings") comes before a listing that only mentions the word somewhere in its description, so Enter opens Settings.
- **Settings → Usage only says what it knows.** The free-pool card said "nothing used yet — full allowance available" when it simply had no reading — next to a counter showing you had already sent a message. It now says "No reading yet", shows when each number was read, and says "Used up" when a provider has refused for the day, even if its headers still look healthy. Plans that can't be bought yet say "Not open yet" instead of "Activating", the Cat Credits card no longer points you to a top-up that is closed, and the explanations no longer credit Supporters who can't exist yet or give a reason for the midnight-UTC reset that isn't true.
  - The memory paragraph appeared twice and its button squeezed its caption into a one-word column off the edge of the card; it now appears once, with its link, in "What these numbers mean", which is folded at the foot of the page. "This week" is now "Last 7 days", which is what it counts. A message Cat could not answer is now stated to be free, which it always was.
- **A shared project link shows the project.** It used to preview as the creator's face — Loki's page showed Cato — or as a broken image when the creator had none. Now the card carries the project's own mark or initial, its name, one line on what it is, and who is behind it.
- **Discover's people are people who have shown up.** On the day the new Discover went live, its "Just listed" row was four untouched accounts with generated names and its People count was mostly the same. A person now appears once they have a name of their own, a bio or a picture, and "Just listed" shows listings, not sign-ups. The count of people on the front page follows. Those accounts still work and still open by link.
- **Search marks the words you typed, not letters inside other words.** Searching "lo" marked the middle of "technological"; now only words that start with what you typed are marked, which is how the search matches them.
- **One keystroke opens one search box.** The header carries the search twice (a bar on wide screens, an icon on phones), and each answered ⌘K, so two dialogs opened on top of each other.
- **Listings made with a test integration key stay off every public list.**
- **A listing with a broken picture shows its initial** instead of breaking the page.
- **Test listings no longer appear on Discover.** The first card there was a listing titled "TEST Session — TEST fixture — safe to delete". Listings whose title marks them as tests are now left out of Discover, its counts, search and the sitemap.

## 2026-10-11

### Added

- **Buy a paid ticket without an account.** On a paid event, a visitor who isn't signed in types their name and pays in Bitcoin, straight to the organizer's wallet. When the payment lands, the page that opens is the ticket: the QR for the door, the time and place. Close the tab before paying and coming back shows the same request, not a new one. The door list shows them by name; a paid ticket can't be given back from its page, and the organizer refunds it another way and records it, since there is no wallet on record to send Bitcoin back to. {#event-paid-guests}
  - Twint, bank and PayPal tickets are still not built; they need business accounts.

### Changed

- **OrangeCat has one mark now, and it is a cat made of one line.** A coil wound inward, two ears on its outer turn — Loki's spiral wearing the cat. It is the same mark in the header, in the browser tab, on the home screen when you install the app, and on every link preview. Until today those were three different drawings, and the tab icon was not an image at all: the file behind it was a web page, so most browsers showed nothing.
- **The front page opens like a product, not a pricing page.** One statement, the mark drawing itself above it, two actions, and real numbers underneath — how many projects are raising, how many people are here, how many studio products are live — counted the same way the directory counts them.
- **The studio is on the front page.** OrangeCat, Loki and Solon with their own faces, and under them every product built on this stack that is live, each one a door to its page. The same list, grouped by layer, now closes the stack page at /ecosystem.
- **A studio product's own page looks like that product.** Loki's project page wears Loki's mark, says it is live, when it last moved, opens its site, and leads to its sibling products.

### Fixed

- **The front page fits a phone, and a studio product's page opens the product.** The line above the headline ran off the right edge of a phone screen; it now shows one phrase there. Loki's page here showed Loki's face but no way to open Loki; it now has the button.
- **Listing pages open again on phones.** Since earlier today, a public product, service or event page with a "Buy" bar at the bottom loaded and then switched to "Something went wrong". The bar asked the browser for something while the page was still being built on the server; it now waits until it reaches the browser.
- **A seller can no longer hide their own reviews, and a buyer can no longer smuggle words past moderation.** Writing to the database directly, a seller could create a back-dated account record that took over their profile and showed an empty track record; a buyer could put arbitrary text where only yes/no answers belong, where hiding the review could not reach it. The server now sets when an account record was created, accepts only the questions OrangeCat asks, and computes each review's and reply's fingerprint itself.
- **Track records count cancellations.** A seller's track record said "N paid deals" including ones later cancelled, without saying so. It now lists cancelled deals next to refunded ones.

## 2026-10-09

### Added

- **Ask your Cat about the people you follow.** "What did people I follow post about Lightning this week?" now searches only the people you follow — their public posts and listings, newest first — instead of all of OrangeCat. Nothing they keep private is ever included.
- **Watch a person, or a topic among the people you follow.** Tell your Cat "tell me when @alice posts" (optionally "…about Lightning"), or "tell me when anyone I follow posts about Bitcoin education", and you get a notification for each new public post until you cancel it — never twice for the same post. It works under a post too: "@cat watch her posts for me".

## 2026-10-08

### Changed

- **Partners now have one home: bitbaum.** OrangeCat's partners page listed an OrangeCat guild that was never founded, so it showed an empty list while bitbaum had the real one. It now takes you straight to [bitbaum's partners](https://bitbaum.orangecat.ch/partners/), where independent engineers apply and the studio approves who is listed.

### Added

- **Decide where money paid to you goes, in order.** On Your money, under "Where your money goes", list your wallets in the order they should be covered: a share of everything that comes in (taxes first, say 25%), then amounts to fill — once, like paying back a debt, or every month, like rent or health insurance. When someone pays you, the whole payment goes to the first line still behind, and the page shows how far each line has got and where the next payment will land. OrangeCat never holds the money: the payer's wallet pays that wallet directly, and with no rule, payments land where they always did. {#money-routes}
  - It covers money sent to you through your profile, your Lightning address, tips and requests. A project or listing with its own wallet keeps receiving there.
  - A debt line can be an address the person you owe holds the key to, so the payment goes straight to them.
- **A deck, made in the room.** In your investor room, open **Deck** and generate a first draft from what the room and your product already say: the problem, the solution, live proof that it is real and moving, your own sections, the numbers, the roadmap and the ask — one claim per slide, nothing invented. Then edit any slide (its layout, words, figures, order), choose dark or light and your accent colour, and present it full screen with speaker notes. Investors open it from the room's **Open the deck**, swipe or arrow through it, link to a single slide, and save it as a PDF with real text. The proof slides read live data every time the deck is opened, so its numbers are never stale; opening the deck counts like any other open. {#room-deck}
- **Wallets for taxes and for paying back debt.** Two new purposes when you add a wallet: _Taxes_ — money set aside for the tax you owe — and _Debt repayment_ — money going back to someone you owe. Like rent or medical wallets, they appear on your profile with their purpose.
- **Every payment remembers what it was worth when it arrived.** When a payment to you is confirmed, OrangeCat now records the Bitcoin price at that moment in Swiss francs, euros, dollars and pounds. If no trustworthy price is available at that moment, it records nothing rather than a guess.
- **The investor room shows the evidence itself.** Open a room and the first screen now answers "is it real, and is it moving": when the product went live, how many changes shipped in the last 30 days, how many were merged to the main branch since it started, and where the roadmap stands — each with its source, generated from the product's public repository and its own records rather than typed by anyone. Below: why the product exists (problem, solution, mission, vision), a week-by-week shipping chart with what recently shipped, and the roadmap by now / next / later. A row of links jumps between sections, a new room's outline asks for the risks, and the page tells the reader plainly that the owner sees what is opened. {#room-evidence}
- **A product's own investor page leads into its room.** Heidi's /investors password now opens Heidi's investor room here. {#room-door}
- **An investor room on every project.** The owner of a project now has a private page for the investors they choose: a headline, the story in sections (the problem, what was built, proof, market, business model, team, roadmap, the ask), dated numbers with how to check each, the deck, documents, and the project's build record from Loki. Each person gets their own link — no account, no password — that says who it is for, and the owner sees, per person, when they opened the room and what they opened inside it. A link can be switched off at any time; its history stays. Open it with "Investor room" in the bar at the top of your project's page. {#room-links}
- **Who opened what, counted honestly.** The first time each person opens their link to an investor room, the owner gets a notification (and an email, which can be turned off). Link previews don't count: pasting a link into WhatsApp, Telegram, Slack or iMessage makes the app fetch the page for its preview card, and those fetches are no longer counted as someone opening it — in investor rooms and on profile claim links, where they were. Nor is the owner's own preview. {#room-opens}

### Fixed

- **"Came in" on Your money counts each sale once, at what it was worth.** From the first sale, a sale would have been counted twice — once as the payment and once as the order — and a year of income converted at today's Bitcoin price, so the income and the tax estimate built on it would both have been off. Each payment now counts once, valued at the price recorded when it arrived. A payment that arrived before prices were recorded is valued at today's rate, and the page says how many were.
- **A payment that timed out is no longer recorded as failed.** When your wallet doesn't answer in time, the Send screen already tells you the payment may still go through. OrangeCat's private record of the send now says the same: "unconfirmed", not "failed", because the money may have moved.

## 2026-10-07

### Added

- **An event page built for whoever opens it.** Most people arrive from a link in a group chat, on a phone, wanting three answers: when, where, am I in. Those now come first — the day and time on the venue's clock, the place, and the ticket — ahead of the description, which used to push them below the first screen.
  - "Add to calendar" opens the phone's own calendar (Google Calendar on Android, the calendar file everywhere else), and "Directions" opens the map at the pin or the address. Both are on the guest's ticket page too, the page they open on the night.
  - Visitors no longer see "Published"; they see "Full" or "Happening now" when that is true. A free event no longer shows a payment box that said "Sign in to buy a ticket" or "This creator hasn't connected a wallet yet".
  - The host sees how many are coming and one button to send the invite link (the share sheet on a phone, copy on a computer); a draft says it takes no tickets yet, and the bar at the top now has **Publish** instead of telling you to go and find it — for every kind of listing, not only events.
  - At the door, each scan says how to take the next guest.
- **Guests don't need an account.** On a free event, "Get a free ticket" asks only for a name — no sign-up, no email. The page it opens is the ticket: the QR for the door, the night's time and place, and "Can't make it" to give the place back. The door list shows guests by the name they gave. So the link a host sends to the group chat works for everyone in it. {#event-rsvp-guests}
  - Paid tickets still need an account; paying without one waits on the other payment rails.
  - The Cat now tells the host to publish the page before sharing it, because a draft takes no tickets.
- **Raise money from one sentence.** Go to /raise, say what you need ("a new roof for the community garden"), and the Cat prices it line by line, writes the title and story, and suggests how to raise it: backing, a loan, or investment. Every price is editable, a preview shows the page as backers will see it, and publishing gives you the link, a QR code and a share button. It works before you sign up; your plan waits for you after sign-in.
- **Back the road.** Under /roadmap, three cards show how to support OrangeCat in the open: fund it, lend to it, or invest, each with what has been raised so far from the public ledger.
- **Tell your Cat about an event and it sets the whole thing up.** A birthday, a meetup or a two-day conference: say what you're planning and the Cat asks what it needs in one message — what and when, where, how many and whether it's private or public, and who pays — then does it. The event page, free or ticketed; a wishlist so people chip in for the actual drinks, gear or venue deposit; a message to each guest or speaker on OrangeCat; and a reminder for you before the day. A public event also gets its announcement drafted, and the Cat can find a venue, caterer or DJ offered on OrangeCat and book the one you choose. Anything that publishes, books or messages someone waits for your okay.
  - The plan fits the event: a party for fifteen gets four things, not a conference's worth.
  - When the event is paid from money a group shares, the Cat puts the spend to that group as a draft proposal instead of spending it — the members vote. A group that decides on Solon gets the proposal prefilled there for a member to file and sign.
  - Want a site of its own (a conference programme, a wedding)? The Cat can ask Loki to build one. It only offers this when you ask for more than the event page.
- **An event from one sentence, mapped, with its crew.** Say "electronic music night at Espresso Bar in Landquart on Friday at 10, techno and house, I need a DJ, two bartenders and someone on the door, 15 CHF" and, after you confirm, the Cat makes the whole event: the address on the map, the music and the vibe on the page, the price in your currency, and the crew posted as open roles. Say "post it" and it goes live. {#event-one-sentence}
  - Anyone looking at the event sees "Crew wanted" with an "I can do this" button per role, which opens a message to you naming the role and the event. Events also have Music and Vibe fields on the form, and the pin moves when you change the address.
- **Find what's on near you.** /events has "What's on near you": share your location or type a place, pick the music and a distance, and get upcoming events nearest first. Or ask your Cat ("any house parties near Zürich this weekend?"); it answers from the same search. {#events-nearby}
- **Event times are the venue's time.** A 22:00 night in Landquart reads 22:00 everywhere: on the page, in lists, at the door, on the venue's page and in what the Cat tells you, whoever reads it and wherever the server is. The Cat now writes "Friday at 10" as 10 at the venue, not 10 in UTC. {#event-time-zones}
- **Tickets with a QR, checked at the door.** Paying for an event gives you a ticket on its page: a QR code, how many people it lets in, and a short code. Free events have "Get a free ticket", "Can't make it" gives the place back, and a full event stops selling before anyone pays. You get a notification with the ticket link. {#event-tickets}
  - At the door, scanning a ticket with a phone camera opens the event's door page and says in one glance: in, already in, or not a ticket for this event. The page lists every guest, with a name search and a manual check-in for a dead phone.
- **A page for the place, with what's on there.** "Make a page for my bar, Espresso Bar, Bahnhofstrasse 5, Landquart" sets up the bar as a place on the map, and its events show under "Happening here". If the bar isn't yours, name its owner and the page waits for them to claim it while you look after it. {#venue-pages}
  - Only whoever runs a place can list events there, so nobody posts onto a bar's page uninvited. The event form picks from the places you run instead of asking for an id.
- **The crew are real people, and the door crew check guests in.** On your event page, put a person on a role by @username; they're notified and see "You're on the crew". Whoever holds the Door or Security role can open the door page and check guests in from their own phone. {#event-crew}
- **Pay your crew and refund tickets, on the record.** Next to each person on the crew, "Pay" sends their fee in Bitcoin from your own connected wallet, or records that you paid them another way (Twint, cash). From the door list you can refund a paid ticket the same two ways; the ticket is cancelled and its place freed. Everything paid out shows on the event, nobody is paid twice for the same role, and a send that fails is recorded as failed. {#event-payouts}
- **Cover pictures.** The event form has a cover picture, and every picture field on OrangeCat can now find an openly licensed photo or generate one with your own AI key, not only take an upload. Send the Cat a photo and ask for it as the cover, or ask it to make one; without an image key it creates the event anyway and tells you where to add one. {#event-cover}
- **The roadmap and the changelog point at each other.** Each roadmap step that shipped links to the days in this changelog that delivered it, and each change here says which roadmap step it was for. The links come from the fleet's shared building-in-public kit, so the other products' pages can show them too.

### Fixed

- **The Cat keeps its instructions when the free model is full.** A prompt too big for the free Groq tier was cut section by section — on "Throw a party on Saturday" twelve sections, the party plan and the tappable answers among them — and still did not fit, so Groq was skipped and the next model answered from what was left: an empty draft and one question. When cutting cannot make it fit and another model can take it whole, it now goes whole.
  - The same happened whenever Groq was merely busy: the prompt had been cut to fit Groq, Groq refused, and the next model was handed the cut version. Any model without Groq's limit now gets the whole prompt — as the fallback, or when it answers first.
- **"Throw a party" gets questions, not an empty card.** Tested against the live model: the Cat answered "Throw a party on Saturday" with a draft titled "Party on Saturday" — no date, no place — and a stiff list of what was "verified" and "unfinished". The step that picks the Cat's tools never saw the event playbook, so it drafted before the reply could ask. It now holds off until you've said when, where, roughly how many and who pays, then sets the plan up. When a reply runs out of time, the Cat says what it did in plain words instead of a report. {#event-one-sentence}
  - Checked again on the live site afterwards: the empty form was gone, but the reply still asked only where and offered a "Create Event" button. The first reply now says what the Cat will set up, asks when, where, how many and who pays in one short sentence (with "Use sensible defaults" one tap away), and offers no button and claims no draft until they are answered.
- **Signing in takes you where you were going.** Opening a link like "ask the Cat: throw a party on Saturday" while signed out, then signing in (or tapping "Start instantly — no email"), landed on the dashboard and the Cat never got your sentence: the sign-in page sent you back to the link, and a second redirect sent you to the dashboard and won. Both now go to the link.
- **Mail to OrangeCat arrives.** The FAQ, status, security, privacy and terms pages and the API description gave hello@, support@, security@ and integrations@orangecat.ch, and none of them was a mailbox, so a security report or a privacy request bounced. They all give cato@orangecat.ch now.
  - The password-reset email template kept in the repository pointed at support@; it gives cato@ too.
  - "Ask for a verified client" on the Sign in with OrangeCat guide opened the Bitcoin backing page; it now opens an email to cato@. The reset email no longer claims a community size nobody counted, and the security docs no longer announce a bug bounty, a security score or a passed penetration test, none of which exists.
- **The careers page no longer lists jobs that do not exist.** It showed four full-time openings with salaries and benefits; it now lists the real ways in — the open-source code, the partners' guild, and backing in Bitcoin. The footer says the code is MIT-licensed instead of "all rights reserved", and /technology names the framework versions the app actually runs.
  - The SDK's README and package metadata said "UNLICENSED (proprietary)"; the SDK is MIT like the rest of the repository. The partner copy no longer mentions an admission course, which does not exist, and the careers page says the partners' guild is not founded yet.
- **A published investment page opens for everyone.** Publishing an investment marked it open, but its public page only showed active ones, so a freshly published offering was a 404 for everyone but its owner, and its Invest card said "not open yet". It now shows as soon as it is published.
- **The Cat can create events again.** Every event the Cat tried to create was refused: it wrote the place to a field events do not have and left the currency on a value the database rejects. The place now lands in the venue address, and the Cat can also set the kind of event, an end time, free entry or a ticket price, and how many people fit.
- **Published events open for everyone.** The public event page only looked for listings marked "active", a status events never have, so a published event opened only for its organizer. Link previews and search results said "Event Not Found" for the same reason. {#event-one-sentence}
- **Buying an event ticket works.** Checkout read a price field events don't have and refused every ticket; it charges the ticket price now. {#event-tickets}
- **"Near me" can find you.** The site told browsers not to share location with itself, so "Near me" could never work. When location can't be had, it now says why — blocked, unavailable or too slow — instead of one sentence for all three. {#events-nearby}
- **Booking requests, booking updates and review reminders reach you.** Their notifications were refused by the database and only logged, so nobody saw them. Every kind of notification the app sends is now on one list the database checks against.
- **Asking the Cat to register something you own works.** It left out the owner and the kind of thing, so every attempt failed.

## 2026-10-06

### Changed

- **Reviews and track records now show far less about you.** Yesterday's version made more public than it should have; this corrects it.
  - **Your sales total is no longer on your profile**, and neither is how many things you have bought. The track record keeps only what helps someone decide whether to trust a seller: how many paid deals, with how many different people, refunds, and what share of customers would deal with them again.
  - **Reviews of buyers are never public.** A seller can still review you, but only the two of you see it, so a purchase can no longer appear on your profile because someone else wrote about it.
  - **Reviewers are anonymous by default.** A customer's review of a seller shows as "a verified buyer" unless the customer ticks "show my name". Reviews written before today are anonymous.
  - **A seller can reply once** to any public review about them.
  - **Anyone signed in can report a review.** OrangeCat can hide its text, and the review then says so rather than quietly changing.
- **Review reminders respect your email settings.** They can be turned off with "Progress & digests" in your notification settings without losing payment receipts, are limited to two emails a day, and several deals waiting at once arrive as one message instead of one each.

### Fixed

- **A payment OrangeCat sends for you now leaves a record on our side.** Until now, money sent from the Send screen or by asking your Cat moved from your wallet and OrangeCat kept no trace that it had. Every send now writes a private record of the payment, the amount and who it went to, and a payment that fails writes one too.
  - The record is private: nobody can read it through the site, including you, for now. Your wallet's own history is still the account of your money; this is OrangeCat's account of what it did with your permission.

## 2026-10-05

### Added

- **Review the people you buy from and sell to, and only them.** Every paid order is now a deal, listed under "Your deals" in the sidebar. Each side can answer a few yes/no questions about the other ("Would you deal with them again?") and add a note. Only the two people in a deal can review it, once each, and a review can never be edited.
  - Both reviews stay hidden until both of you have written, or 30 days pass, so neither side can read the other's review and answer it. After that, nobody can add one.
  - There are no stars. A yes/no answer keeps its meaning however many reviews someone has, where star averages drift until everyone has 4.8.
  - Tips never become deals. A gift tests nothing about whether anyone delivered.
- **You're asked to review, so reviews actually get written.** A few days after a deal is paid, each side gets a notification and an email asking how it went, and one more a few days before the review window closes. When the other person reviews you, you hear about it at once (that they reviewed, not what they said). Your Cat's suggestions on the dashboard now include the deal most in need of your review.
  - Nobody is asked about the same deal more than twice by the reminder, and never after they have reviewed or the window has closed.
- **Profiles show a track record.** A profile now shows what OrangeCat itself saw: how many paid deals the person had, with how many different people, how many were refunded, and what share of the reviews about them say "would deal again". The counts come from settled payments nobody typed in. A profile with no deals shows nothing new.

## 2026-10-02

### Added

- **Explain a transaction by telling your Cat what it was for.** Say "the 0.002 that came in on Tuesday was the laptop for Amina" and the Cat, after you confirm, saves it as your note on that transaction. If the wallet publishes its ledger, the note appears there publicly, and it counts toward the wallet's transparency score. Ask the Cat about your wallets and it now lists the recent transactions that still have no note, and the score as the ledger page computes it.
  - The Cat only saves a note on a transaction the wallet actually has; it refuses an id it cannot find rather than saving a note that would never appear.
- **A fund's page shows where to check where its money went.** When a cause, research or project page's receiving wallet is fully public and publishes its ledger, the page now says "This fund publishes its ledger" and links to it: every transaction, read from the chain, with the owner's note on what each was for. Funds that have not opted in show nothing new.

### Fixed

- **A project owner can see their project wallet's transactions.** The transaction history checked only who created the wallet row, so the owner of a project wallet could be refused their own history. It now uses the same owner check as every other wallet action.

## 2026-09-30

### Changed

- **Every FAQ answer has its own link.** Open a question on /faq and share the address: `/faq#is-orangecat-free-to-use` opens straight at that answer. The page no longer needs its scripts to open a question, and search engines now read the questions and answers directly.
  - The FAQ, the blog and Solon's pages now share one markdown reader (bip-kit 0.5), so a fix to it reaches all of them.

### Fixed

- **Signing in from Solon or Loki looks like it.** The sign-in screen now says "Continue to Solon" beside the form, explains that it is one account with one password, and its back link returns you to the app you came from instead of OrangeCat's home page.
- **Signing in to Solon and Loki with an email you added later.** If you added or changed your email after creating your account (including an account you started without one), OrangeCat told the other app you had no email, and Solon turned you away. It now sends the email your account has.

## 2026-09-28

### Added

- **Sign in without a password.** On the sign-in screen, choose "Email me a sign-in code instead": type your email, get a six-digit code, enter it. New here? The same code creates your account. Solon's sign-in uses it too, and so does Loki's "Sign in with OrangeCat".
  - The email carries only the code — no link to click — so a notification on your phone is enough.
  - Accounts with two-factor authentication still get their second step.
  - Codes can only be requested a few times in a row for any one address, so nobody can flood your inbox with them.
- **What you can do here, on one page.** Every thing this place can do, in plain words, with an example, the three steps, and a Start button — at /what-you-can-do, from the sidebar, the footer, the create page and How it works.
  - Grouped by what you want: earn, raise money, borrow or lend, do it together, move money, or just ask your Cat.
  - The page starts with a box: say what you want in one sentence and your Cat drafts it. No account needed to read the map.
  - The list is generated from the same registry that runs the app, so a new capability appears here the day it ships.
- **Say where your public money should go.** Of the money you owe the public, how would you divide it between your locality, your region and your nation? Nobody asks. Now you can say it — and see what the people of your place would choose.
  - Three sliders that always add up to 100, under Your civic split in the dashboard. Show it on your profile or keep it to yourself; it counts either way, anonymously, once three people in a place have declared.
  - It changes nothing about what the law takes or where it goes. It says where you stand, and it will decide where what you give voluntarily goes once local funds exist.
  - The average per place is public, so anyone — including the Solon map to come — can read what a locality would choose.
  - Cat can set it from a sentence: “send 60% of my public money to Witikon”.
- **New essay: Where the Wall Is.** One Hetzner box runs the whole studio today. The piece gives the order in which it stops being enough, what fixes each wall, and why the only one that costs real money is tokens, not servers.

- **Organisations know what kind of body they are, and where.** The kinds of collective — circle, family, association, cooperative, collective, company, guild, DAO, town, network state, local fund — are now one list shared with Solon, and an organisation can say where it belongs (country, region, locality) and what it legally is.
  - "Nonprofit" is now "Association", which is what the world calls it (in Switzerland, a Verein). Existing organisations were renamed.
  - A town or a local fund cannot be founded without a place; everything else may add one.
  - Legal status is a fact with evidence — informal, registered, or recognised tax-exempt — and only the last may ever be described as receiving deductible gifts.
  - A **Local fund** template, Witikon first: money residents direct to their own place, governed by them, on top of what the law takes.

### Improved

- **A shorter sidebar, one page for your things, a door on Home.** The sidebar had fifteen kinds of thing behind four chevrons. Now it has six lines. Everything you made or joined is one page, My things, and Home starts with a box: say what you want and your Cat drafts it.
  - My things groups what you have by what you wanted — earn, raise money, borrow or lend, do it together — with its state and a link into it.
  - Sidebar: Cat · Home · My things · Money · Messages · What you can do. People, Work and More stay folded.
  - Timeline and Explore moved under More; the phone tab bar is unchanged.

### Platform

- **Roadmap and changelog now come from the fleet's canonical record.** `ROADMAP.md` and `CHANGELOG.md` at the repository root are the record; the fleet map ingests them and /roadmap and /changelog render what the map holds. The local copies the pages used to read are gone.

## 2026-09-20

### Added

- **Bring a Claude key straight to Cat.** Anthropic is now wired directly, so a Claude key works on its own instead of having to go through OpenRouter. Getting a key from any provider is one click. And there is finally one page explaining what actually powers Cat.
  - Anthropic joins Groq, OpenRouter, OpenAI, Together AI, xAI and DeepSeek as a direct provider — paste your key and Cat uses it.
  - Choosing a provider now shows a button straight to that provider’s own key page, naming where it sends you, instead of four words of grey text under the password box.
  - “How Cat runs” explains the four ways to power Cat — free pool, credits, your own key, your own machine — with what each costs, where your words go, and what each is bad at. Local models are genuinely weak at taking actions, and it says so.
  - Memory moved to its own settings tab. What Cat remembers about you is not a billing setting and should not be buried under one.
  - Cat Credits stated two different prices on two adjacent screens. Both now read from one source.
  - Image generation was described as free; it does not use your daily messages, but it is billed to Cat Credits, and it now says that.
  - Claude Fable 5.1 was missing because Fable 5 still worked — so nothing detected it. The catalogue check now also notices when a newer version of a model we use has shipped.

### Improved

- **Cat keeps more of your conversation.** Cat's instructions are larger than the free tier allows in one go, so some are trimmed on every message. It was trimming your conversation before the generic advice. Now it is the other way round.
  - What Cat knows about you — your listings, your history — is now the last thing given up, not the second.
  - When it does have to shorten what it knows about you, it now keeps as much as the free tier has room for. It was throwing all of it away over a handful of tokens.
  - On an ordinary message this keeps a turn of conversation that used to be discarded.
  - Fixed a diagnostic that reported your context as discarded when it was present, which is the kind of thing that sends whoever is debugging at the wrong problem.

### Fixed

- **Cat keeps its footing when the free tier runs short.** When Cat's instructions do not fit the free tier, some are trimmed. Two of the ones it trimmed early were the ones telling it how to answer someone having a hard time. Those are now the last things it will ever give up.
  - If you write to Cat about a difficult situation, it no longer risks answering with a business strategy because it was short on room that minute.
  - Three newer parts of its instructions were being kept no matter what, purely because nobody had classified them — they were taking up room that your own information should have had.
  - A check now fails the build if any part of Cat’s instructions is left unclassified, so this cannot happen quietly again.
- **Cat on a phone, fixed end to end.** A pass over every screen of Cat and AI settings on a small screen. The box you type in stayed put, replies stopped showing their own formatting marks, and the navigation bar stopped being see-through.
  - The message box no longer floats into the middle of the screen when the keyboard opens.
  - Replies render quotes and code blocks properly instead of printing the raw “>” and backticks.
  - Your remaining daily messages were being covered by the conversations button, so the count read “f 10 left”. Both now sit in the toolbar side by side.
  - Suggested prompts are one recommendation plus a row you swipe, and the row changes between visits rather than showing the same four boxes forever.
  - The bottom navigation bar is opaque and stays full size — page content used to be readable straight through it, and buttons at the end of a page sat underneath it.
  - The round button above the bar says “Receive”; it was an unlabelled QR icon.
  - The model picker dims the page behind it, closes with Escape, and its locked models are now links to the page that unlocks them.
  - Cat no longer claims a reply “fell back to Groq because Groq was rate-limited” — it names the model that actually answered.

### Platform

- **Prices are real; the checkout is deliberately shut.** You can now read exactly what Cat costs on every route. You cannot pay us yet, on purpose: OrangeCat is not a registered company, so it must not take money. Paying other people was never affected.
  - One switch now decides whether OrangeCat may charge at all, it is off unless explicitly turned on, and every path that takes money for OrangeCat refuses behind it on the server.
  - Before this, the only thing in the way was whether a receiving wallet happened to be configured — an infrastructure setting standing in for a legal decision, which would have opened the till as a side effect of testing.
  - An invoice already paid still credits. Shutting a till must never strand money somebody already sent.
  - Reaching the top-up screen now explains why it is shut and what still works, instead of showing a disabled button labelled “soon”.
  - Paying other people on OrangeCat is untouched and always will be — that money goes directly to them at 0% fees and never passes through us.

## 2026-09-19

### Improved

- **Build it with Loki now asks before it builds.** The handoff to Loki carried this page’s title and one public sentence, and an agent started work on exactly that. Loki now interviews you first — a few short questions about who it is for and what finished looks like — and builds from your answers.
  - Five questions, one at a time, each skippable; the build starts as soon as you are done.
  - Your answers become the project profile Loki plans milestones and briefs its agents from.
  - Questions are phrased around your actual page, so you are never asked what it already says.

## 2026-09-17

### Added

- **Dates read the way you read them.** OrangeCat wrote every date the American way — March 15, 2027 — regardless of where you are. Date format is now a setting, and left alone it follows the country on your profile.
  - Settings → Date Format offers day first (15 Mar 2027), month first (Mar 15, 2027) or year first (2027-03-15).
  - Left on automatic it is inferred from your country, then your currency — so moving country changes your dates without you touching anything.
  - Most of the world, and most of this platform, writes the day first. Signed-out pages now do too.
- **Every wallet has a page of its own.** A wallet used to exist only as a card inside somebody’s profile. It now has its own address you can send someone — and the on-chain numbers behind it were corrected.
  - orangecat.ch/wallets/<id> shows a wallet’s label, category, owner and payment handle, with a QR code.
  - Balances and transaction history now scan both of a wallet’s derivation chains. Scanning only one under-reported any wallet that had ever spent, and made outgoing payments look larger than they were.
  - A wallet that does not exist answers 404 rather than a page saying it does not exist.

## 2026-09-15

### Fixed

- **Balances say when they were last checked.** A number nobody has read is no longer displayed as zero. Projects showed “Bitcoin Balance CHF 0.00” whether or not anyone had ever asked the blockchain.
  - A project’s Bitcoin balance reads “Not checked yet” until it has actually been read.
  - The Wallets tab is visible on a profile instead of hidden in the overflow menu — it answers “how do I pay this person?”.
  - Fixed wallets that all claimed to be the primary one, which made “the primary wallet” resolve to a deleted row.

## 2026-09-14

### Added

- **AI assistants are now Companions, and they remember you.** A companion’s memory belongs to the person talking to it, not to whoever created it — and the owner can no longer read other people’s conversations.
  - The conversation is the page: talking to a companion is the main surface, not a tab.
  - Cloning a companion copies its definition and none of its memories.

### Platform

- **Free AI that actually answers.** The free model chain had never worked end to end. It now has three genuinely free providers, ordered so the scarcest runs out last.
  - Gemini added as a third free provider, verified with a real key rather than a claim.
  - Providers are drained in order of capacity, so the smallest quota is not spent first.
  - An empty response is treated as a failed provider rather than a finished answer.
  - Cat says so when the last free provider is exhausted, instead of going quiet.

## 2026-09-12

### Fixed

- **Six public tables had row-level security switched off.** Six tables readable with the public key had no row-level security enabled. Now they do.

## 2026-09-11

### Added

- **Cat can read the web, and has to cite it.** Cat can search and read pages, and every claim drawn from one carries a link the reader can follow and check.
  - Cat can commission a real, deployed website through Loki.
  - A project published through the API can be taken back down again.

## 2026-09-10

### Added

- **Set a page up for someone else.** You can create a profile or project on behalf of someone who has no account, and hand it over in one transaction. Until they claim it, it is visible and clearly theirs.
  - A free @orangecat.ch address is the default, and buying a custom domain is one step.
  - Cat asks for permission by name before acting, and one consent card covers identical requests.

## 2026-09-08

### Added

- **Wallets show what they actually received and sent.** On-chain history on the wallet card, with the net movement for that wallet rather than the transaction’s total.
  - Every extended-key wallet used to report exactly 0 BTC, because the endpoint the code called had never existed. It now derives addresses and scans them.
  - “We could not read the chain” is shown as a failure with a retry, never as an empty list.

## 2026-09-07

### Fixed

- **Payments stopped being sent to wallets that cannot receive.** New users were routed to a wallet with no way to accept money, and a send-only wallet connection took the whole receiving path down with it.
  - “Looks good” on a wallet now means “can be paid” — a real probe, not a shape check.
  - The sign-in round trip was broken in three places and is fixed.
  - /api/health/ai exists, because the Cat’s provider chain had died twice without anyone noticing.

## 2026-07-31

### Added

- **Spending caps for Cat, and payments any machine can make.** Two guardrails-and-rails updates: hard Bitcoin spending limits on Cat payment actions, and a documented API loop so any agent or script can discover, buy, and verify settlement.
  - Set a max-per-payment cap and a daily Bitcoin budget in Cat → Permissions; Cat cannot exceed them even after you confirm.
  - New public API endpoints: create a payment for any public listing and poll it until it settles — with an integration key or no account at all.
  - The full machine-buying walkthrough is in the live API spec at /api/v1/openapi.json.

## 2026-07-29

### Added

- **Your Cat learns from real outcomes.** Cat now sees what actually happened to what you created together — published, funded, settled — and grounds its advice in those outcomes instead of guesses.
  - New Track Record in the Cat hub’s Context tab: created → published → funded, with settled Bitcoin per entity.
  - The same record is part of Cat’s own context, so suggestions lean on what worked for you.
  - Fixed: actions that asked for your confirmation could fail outright; confirmations now work.

## 2026-07-22

### Added

- **Discover, sharper and searchable.** Find what matters by meaning, not just keywords — and let search engines find it too.
  - Public semantic search across the economy: projects, people, and offers, matched by intent.
  - Discover now server-renders a crawlable content strip, so published work is indexable and shareable.

## 2026-07-21

### Added

- **A two-sided market.** The platform now indexes what people want, not only what they offer — and introduces the two sides.
  - A public open-demand feed: browse what the community is looking for.
  - Two-sided introductions surface matches between demand and supply.
- **Support in Bitcoin.** A Bitcoin-native Supporter checkout — back the platform directly, settled on Lightning or on-chain.

## 2026-07-19

### Platform

- **Wired to Loki.** OrangeCat is the economic layer for Loki — and now the wiring runs both ways.
  - Settled funding on a project or cause signals the Loki fleet automatically.
  - Embedded the Loki feedback widget — OrangeCat runs as its own second customer.

## 2026-07-14

### Improved

- **Cat Credits go-live plumbing + steadier sessions.** Groundwork for paid Cat Credits, and a fix so auth-gated pages resolve instead of spinning.
  - Cat Credits go-live is now environment-driven, with a wallet-verification step.
  - Closed a hydration gap that could pin logged-in pages on a loading spinner.

## 2026-07-13

### Added

- **Cat-first, and payable on publish.** Your Cat is the front door, and publishing something payable is a guided, one-link step.
  - The dashboard routes everyone to the Cat hub.
  - Publishing a payable entity nudges you to connect a wallet and hands you a payable public link.
  - Hardened a public-profile data-exposure path.

## 2026-07-09

### Added

- **Peer-to-peer Bitcoin loans.** Lend and borrow directly: offers, obligations, and payment handoffs — no bank in the middle.

## 2026-07-08

### Improved

- **Funding transparency you control.** Per-entity controls over how much of your funding picture is public — transparency by choice.

## 2026-06-17

### Platform

- **Log in with OrangeCat.** OrangeCat became an OpenID Connect provider — one identity you can carry across the ecosystem.

## 2026-06-12

### Platform

- **Self-hosted and sovereign.** Moved to fully self-hosted infrastructure — the platform runs on hardware we control.
