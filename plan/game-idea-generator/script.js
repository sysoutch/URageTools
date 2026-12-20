const genres = [
  "Action",
  "Platform game",
  "Shooter game",
  "First-person shooter",
  "Hero shooter",
  "Light gun shooter",
  "Shoot 'em up",
  "Fighting game",
  "Beat 'em up game",
  "Stealth game",
  "Survival game",
  "Rhythm game",
  "Battle Royale game",
  "Action-adventure",
  "Survival horror",
  "Metroidvania",
  "Adventure",
  "Text adventure",
  "Graphic adventure",
  "Visual novel",
  "Interactive movie",
  "Real-time 3D adventure",
  "Puzzle",
  "Breakout clone game",
  "Logical game",
  "Physics game",
  "Programming game",
  "Puzzle-platform game",
  "Trial-and-error / exploration",
  "Hidden object game",
  "Reveal the picture game",
  "Tile-matching game",
  "Traditional puzzle game",
  "Role-playing",
  "Action RPG",
  "CRPG",
  "MMORPG",
  "Roguelike",
  "Tactical RPG",
  "Sandbox RPG",
  "First-person party-based RPG",
  "Monster-taming",
  "Simulation",
  "Construction and management simulation",
  "Life simulation",
  "Vehicle simulation",
  "Strategy",
  "4X game",
  "Artillery game",
  "Auto battler",
  "Multiplayer online battle arena",
  "Real-time strategy",
  "Real-time tactic",
  "Tower defense",
  "Turn-based strategy",
  "Turn-based tactic",
  "Wargame",
  "Grand strategy wargame",
  "Sport",
  "Racing",
  "Sports game",
  "Competitive",
  "Sports-based fighting",
  "MMO",
  "Board game",
  "Card game",
  "Parental Sim",
  "Casino game",
  "Digital collectible card game",
  "Digital therapeutic video game",
  "Gacha game",
  "Horror game",
  "Idle game",
  "Party game",
  "Photography game",
  "Social deduction game",
  "Trivia game",
  "Typing game",
  "Advergame",
  "Art game",
  "Casual game",
  "Christian game",
  "Educational game",
  "Esport",
  "Exergame",
  "Personalized game",
  "Serious game",
  "Live Interactive Game",
  "Sandbox",
  "Creative",
  "Open world"
];

const themes = [
	"Time Travel", "Space Exploration", "Underwater", "Post-Apocalyptic", 
	"Medieval", "Cyberpunk", "Steampunk", "Underground", "Dystopian", 
	"Mythical Creatures", "Mystery", "Island Survival", "Robotics", 
	"Ancient Civilizations", "Virtual Reality", "Magic", "War", 
	"Fairy Tale", "Superhero", "Detective", "Zombies", "Aliens",
	"Apocalyptic", "Alternate History", "Space Opera", "Cyberpunk", "Mythology",
	"Ancient Egypt", "Medieval Times", "Future Society", "Underwater World", "Space Station",
	"Post-Apocalyptic Earth", "Cyberpunk City", "Steampunk Era", "Dystopian Society", "Fantasy Realm",
	"Mystery Investigation", "Island Paradise", "Robotics Lab", "Ancient Ruins", "Virtual Museum",
	"Space Colony", "Underground Cave", "Historical London", "Fantasy Kingdom", "Time Loop"
];

const mechanics = [
	"Time Manipulation", "Physics-based Puzzles", "Resource Management", 
	"Stealth", "Co-op Gameplay", "Turn-based Combat", "Crafting System", 
	"Character Customization", "Economy System", "Roguelike Elements",
	"Multi-World Travel", "Memory Manipulation", "Emotional Bonds", 
	"Environmental Storytelling", "Skill Trees", "Level Building", 
	"Vehicle Combat", "Magic System", "Inventory Management", 
	"Dialogue Trees", "Building Mechanics", "Real-time Strategy", 
	"Procedural Generation", "Narrative Choice", "Character Progression",
	"Multiplayer Co-op", "Competitive PvP", "Social Interaction",
	"Augmented Reality", "Haptic Feedback", "Voice Recognition", "Crafting", 
	"Exploration", "Combat", "Puzzle Solving", "Storytelling", "Character Development",
	"Resource Gathering", "Building", "Trading", "Skill Learning", "Combat System",
	"Time Management", "Decision Making", "Strategy Planning", "Cooperation", "Competition",
	"Survival Mechanics", "Environmental Interaction", "Item Management", "Map Navigation",
	"Quest Completion", "Achievement System", "Progression Tracking", "Dynamic Events"
];

const settings = [
	"Ancient Egypt", "Future Mars Colony", "Underwater City", 
	"Medieval Castle", "Cyberpunk City", "Post-Apocalyptic Wasteland", 
	"Space Station", "Underground Cave System", "Historical London", 
	"Fantasy Kingdom", "Virtual Reality World", "Time Loop", 
	"Deep Space", "Island Paradise", "Suburban Neighborhood",
	"Underground Laboratory", "Ancient Ruins", "Space Station", 
	"Floating Islands", "Virtual Museum", "Dystopian City", 
	"Steampunk Workshop", "Post-Apocalyptic Desert", "Ancient Temple",
	"Underwater Research Station", "Space Colony", "Ancient Library",
	"Cyberpunk Subway", "Post-Apocalyptic City", "Medieval Village",
	"Virtual Reality Arena", "Steampunk Airship", "Time Travel Hub",
	"Ancient Observatory", "Space Mining Facility", "Underground City",
	"Cyberpunk Hospital", "Post-Apocalyptic Farm", "Medieval Tavern",
	"Virtual Reality Theme Park", "Steampunk Observatory", "Time Loop Laboratory",
	"Ancient Tomb", "Space Research Station", "Underwater Resort",
	"Cyberpunk Market", "Post-Apocalyptic Library", "Medieval Castle Siege",
	"Virtual Reality Training Center", "Steampunk Workshop", "Time Travel Museum"
];

const objectives = [
	// Basic objectives
	"save the World", "find the Missing Artifact", "survive the Night", 
	"discover the Truth", "escape from a Prison", "restore Peace", 
	"find Your Family", "Defeat the Villain", "Solve the Mystery", 
	"collect all items", "complete the quest", "become the champion", 
	"Restore the Ancient Power", "Save the Planet", "Uncover the Secret",
	"Find the Lost Civilization", "Stop the Catastrophe", "Restore the Balance",
	"Escape the Maze", "Defeat the Boss", "Collect All Treasures",
	"Rescue the Innocent", "Uncover the Conspiracy", "Save the Kingdom",
	
	// Dynamic combinations that will be replaced
	"Save the {theme} World", "Find the {theme} Artifact", "Survive the {theme} Night", 
	"Discover the {theme} Truth", "Escape from the {theme} Prison", "Restore {theme} Peace", 
	"Find Your {theme} Family", "Defeat the {theme} Villain", "Solve the {theme} Mystery", 
	"Collect All {theme} Items", "Complete the {theme} Quest", "Become the {theme} Champion", 
	"Restore the {theme} Power", "Save the {theme} Planet", "Uncover the {theme} Secret",
	"Find the Lost {theme} Civilization", "Stop the {theme} Catastrophe", "Restore the {theme} Balance",
	"Escape the {theme} Maze", "Defeat the {theme} Boss", "Collect All {theme} Treasures",
	"Rescue the {theme} Innocent", "Uncover the {theme} Conspiracy", "Save the {theme} Kingdom"
];

const characters = [
	"Hero", "Explorer", "Scientist", "Detective", "Warrior", 
	"Innovator", "Survivor", "Mystic", "Engineer", "Sorceress",
	"Knight", "Spy", "Pirate", "Alien", "Robot", "Time Traveler",
	"Archaeologist", "Sage", "Mercenary", "Villain", "Guardian",
	"Child", "Elder", "Maiden", "Wanderer", "Champion",
	"Leader", "Rebel", "Scholar", "Assassin", "Healer",
	"Merchant", "Artist", "Farmer", "Blacksmith", "Noble",
	"Outlaw", "Sailor", "Chef", "Farmer", "Alchemist",
	"Captain", "Wizard", "Ninja", "Samurai", "Barbarian",
	"Priest", "Monk", "Rogue", "Bard", "Druid",
	"Paladin", "Ranger", "Warlock", "Cleric", "Berserker",
	"Shaman", "Oracle", "Sorcerer", "Enchanter", "Illusionist",
	"Technician", "Cyborg", "Android", "Geneticist", "Architect",
	"Historian", "Philosopher", "Alchemist", "Engineer", "Inventor",
	"Diplomat", "Politician", "Merchant Lord", "King", "Queen",
	
	// Occupational/Profession-based characters
	"Acrobat", "Assassin", "Baker", "Bartender", "Bishop", 
	"Blacksmith", "Bounty Hunter", "Brigand", "Caretaker", "Carpenter",
	"Clerk", "Cook", "Courier", "Curator", "Dancer", 
	"Doctor", "Duelist", "Ensign", "Engineer", "Envoy",
	"Farmer", "Ferryman", "Fisherman", "Florist", "Gambler",
	"Gardener", "Geologist", "Guard", "Guide", "Herald",
	"Huntsman", "Innkeeper", "Jeweler", "Judge", "Keeper",
	"Librarian", "Lumberjack", "Magician", "Mariner", "Mason",
	"Merchant", "Minstrel", "Monk", "Nanny", "Navigator",
	"Noble", "Novice", "Orphan", "Outlaw", "Painter",
	"Paramedic", "Peasant", "Performer", "Physician", "Pilot",
	"Poet", "Priest", "Professor", "Racer", "Reaper",
	"Researcher", "Sailor", "Scribe", "Scout", "Servant",
	"Shaman", "Singer", "Smith", "Soldier", "Spy",
	"Steward", "Student", "Swordsman", "Tanner", "Teacher",
	"Thief", "Tinker", "Tutor", "Urchin", "Vagrant",
	"Village Chief", "Wanderer", "Warrior", "Witch", "Wizard",
	"Woodsman", "Yardkeeper", "Zookeeper",
	
	// Fantasy/Mythological characters
	"Adventurer", "Aeromancer", "Alchemist", "Ambassador", "Anarchist",
	"Anchorman", "Apprentice", "Architect", "Armorer", "Artificer",
	"Astrologer", "Astronomer", "Attendant", "Augur", "Aviator",
	"Baker", "Barber", "Barrister", "Bastard", "Battlemage",
	"Beastmaster", "Berserker", "Bishop", "Blackguard", "Blademaster",
	"Blessed", "Bounty Hunter", "Brigand", "Brawler", "Brewer",
	"Brigadier", "Broker", "Bureaucrat", "Butcher", "Cabinetmaker",
	"Caliph", "Cannibal", "Captain", "Cardinal", "Caravaner",
	"Carpenter", "Cartographer", "Catalyst", "Champion", "Chancellor",
	"Charlatan", "Charioteer", "Chef", "Chieftain", "Chief",
	"Chronomancer", "Chronicler", "Clerk", "Cleric", "Cobbler",
	"Collector", "Commander", "Commoner", "Conjurer", "Constable",
	"Consort", "Consultant", "Contessa", "Cook", "Corporal",
	"Cosmologist", "Courtier", "Crafter", "Criminal", "Crusader",
	"Curator", "Custodian", "Cutter", "Dancer", "Dark Mage",
	"Dart Thrower", "Deacon", "Dealer", "Defender", "Dervish",
	"Dictator", "Diplomat", "Disciple", "Diviner", "Doctor",
	"Doomsayer", "Doppelganger", "Dragonlord", "Druid", "Duelist",
	"Dung Collector", "Dungeon Master", "Dwarven Smith", "Elder", "Emperor",
	"Empress", "Enchantress", "Engineer", "Enlightened", "Entertainer",
	"Envoy", "Epicurean", "Erudite", "Estate Owner", "Exile",
	"Executor", "Expert", "Explorer", "Exterminator", "Eye of the Storm",
	"Falconer", "Farmer", "Farseer", "Ferryman", "Fetishist",
	"Fiddler", "Field Marshal", "Fighter", "Filcher", "Fire Mage",
	"Fisherman", "Fletcher", "Florist", "Florist", "Flutist",
	"Fortune Teller", "Fountain Keeper", "Fox", "Fugitive", "Futurist",
	"Gambler", "Gardener", "Gargoyle", "Gardener", "Gargoyle",
	"Giant", "Giant Slayer", "Gnome", "Goatherd", "Goldsmith",
	"Gourmet", "Grand Master", "Grandfather", "Grandmother", "Grave Digger",
	"Great Mage", "Guardian", "Guild Master", "Guru", "Gunner",
	"Hacker", "Halo", "Harbinger", "Harlequin", "Haruspex",
	"Hatchet Man", "Hawk", "Healer", "Heir", "Herbalist",
	"Heretic", "Hermit", "Hero", "Herald", "Hippie",
	"Historian", "Hoarder", "Honey Gatherer", "Hoodlum", "Horseman",
	"Horticulturist", "Hound", "Huckster", "Huntress", "Huntsman",
	"Hussar", "Hypnotist", "Ice Mage", "Idiot", "Idol",
	"Illusionist", "Infiltrator", "Inquisitor", "Instructor", "Instrumentalist",
	"Interceptor", "Interrogator", "Inventor", "Investigator", "Ironworker",
	"Jailer", "Jester", "Jeweler", "Journeyman", "Judge",
	"Juggler", "Jungle Guide", "Keeper", "King", "Knight",
	"Laborer", "Lancer", "Landowner", "Landsknecht", "Larva",
	"Layman", "Laywoman", "Lecturer", "Legionnaire", "Leprechaun",
	"Librarian", "Lich", "Lightbringer", "Linguist", "Lion",
	"Lizardman", "Lorekeeper", "Lore Master", "Lumberjack", "Lunatic",
	"Lyricist", "Mage", "Magician", "Magistrate", "Maid",
	"Majordomo", "Mama", "Mammoth", "Man-at-Arms", "Mandarin",
	"Marauder", "Marine", "Mariner", "Marquis", "Martyr",
	"Master", "Matriarch", "Maven", "Mender", "Mercenary",
	"Merchant", "Messenger", "Metalworker", "Midwife", "Militia",
	"Milliner", "Miner", "Minstrel", "Mistress", "Mole",
	"Monger", "Monk", "Monster", "Moocher", "Moorland Wanderer",
	"Mortician", "Moss", "Moth", "Moulder", "Mover",
	"Mugger", "Mule Driver", "Mummer", "Muse", "Musician",
	"Mystic", "Mythologist", "Nanny", "Narcissist", "Necromancer",
	"Noble", "Nobleman", "Noblewoman", "Nomad", "Nurse",
	"Oarsman", "Observer", "Occultist", "Ogre", "Old Man",
	"Old Woman", "Oracle", "Orator", "Orbiter", "Orderly",
	"Orphan", "Outlaw", "Outrider", "Outsider", "Overseer",
	"Pactmaker", "Pagan", "Pain Dealer", "Paladin", "Pallbearer",
	"Paparazzi", "Paragon", "Paradox", "Paragon", "Paramedic",
	"Parchment", "Pardoner", "Parsley", "Passenger", "Pastor",
	"Patron", "Patriot", "Patrolman", "Patriot", "Paver",
	"Paw", "Peach", "Peasant", "Peeper", "Pentacle",
	"Performer", "Persecutor", "Pervert", "Pest", "Pestilent",
	"Pestilence", "Petitioner", "Phantom", "Philosopher", "Phlebotomist",
	"Pianist", "Pilgrim", "Pilot", "Pioneer", "Pirate",
	"Pistol", "Plague", "Plague Doctor", "Plaguebearer", "Planter",
	"Planner", "Plunderer", "Poet", "Polearm", "Policeman",
	"Politician", "Ponderer", "Pontiff", "Pope", "Potion Maker",
	"Praetor", "Prankster", "Preacher", "Preceptor", "Predator",
	"Prelate", "Premier", "Presbyter", "President", "Presser",
	"Priest", "Princess", "Prince", "Princess", "Prisoner",
	"Professor", "Prophet", "Protagonist", "Protege", "Protector",
	"Providence", "Prowler", "Psychologist", "Pupil", "Puppeteer",
	"Puritan", "Purveyor", "Pyromancer", "Quartermaster", "Queen",
	"Rabbi", "Racer", "Raid", "Raid Leader", "Ranger",
	"Rascal", "Rat", "Raven", "Reaper", "Rebel",
	"Recluse", "Recon", "Reconnaissance", "Reformer", "Refrigerator",
	"Regent", "Reign", "Reincarnate", "Relic", "Remnant",
	"Reptile", "Rescuer", "Resident", "Restorer", "Retainer",
	"Rider", "Rift", "Rigger", "Rival", "Rogue"
];

const platforms = ["PC and console", "PC", "Console", "Mobile", "Browser", "Handheld", "VR"];

// {part} is the word, {a part} puts "a" or "an" in front of it, {place} is the setting with the article it needs.
const gameIdeas = [
	"{a genre} where you {objective} in {place} using {mechanic1}",
	"{a genre} where players {objective} in {place} using {mechanic1}",
	"{a genre} that combines {mechanic1} with {mechanic2} to create unique gameplay",
	"{a genre} featuring {mechanic1} and {mechanic2} in {place}",
	"Players control {a character} in {place} with {a theme} theme to {objective} using {mechanic1}",
	"{a genre} with {a theme} theme where {mechanic1} and {mechanic2} blend together",
	"In {place} with {a theme} theme, players must {objective} using {mechanic1} to survive",
	"{a genre} where {mechanic1} is the core mechanic to {objective}",
	"{a genre} built on {mechanic1} where players {objective} in {place}",
	"Players {objective} in {place} using {mechanic1} to overcome {mechanic2} obstacles",
	"{a genre} with {a theme} theme where players {objective} through {mechanic1} challenges",
	"{a genre} where {mechanic1} and {mechanic2} work together to {objective}",
	"In {place}, players {objective} using {mechanic1} and {mechanic2}",
	"{a genre} where {mechanic1} is the key to {objective} in {place}",
	"Players {objective} in {a genre} with {a theme} theme, using {mechanic1} and {mechanic2}"
];

const byId = id => document.getElementById(id);
const ideaText = document.querySelector('.idea-text');
const ideaType = document.querySelector('.idea-type');
const ideaDetails = document.querySelector('.idea-details ul');
const savedKey = 'gameIdeaGeneratorSaved';
const pools = { genre: genres, theme: themes, setting: settings, mechanic1: mechanics, mechanic2: mechanics, objective: objectives, character: characters, platform: platforms };
for (const name in pools) pools[name] = [...new Set(pools[name])];
const picks = [...document.querySelectorAll('[data-pick]')];

let idea = null;
let recent = [];
let saved = readSaved();
let listName = 'recent';

function readSaved() {
	try {
		const list = JSON.parse(localStorage.getItem(savedKey));
		if (Array.isArray(list)) return list.filter(item => Object.keys(pools).every(name => typeof item?.[name] === 'string') && gameIdeas[item.template]);
	} catch { /* Start without saved ideas. */ }
	return [];
}

/* ---------- Words ---------- */
// Names and short forms keep their capitals inside a sentence.
const properNames = /^(Egypt|Mars|London|Christian|English|VR|PvP|RPG|CRPG|MMORPG|MMO|4X|3D|PC)$/;

function lower(text) {
	return text.replace(/(zombie|alien|creature|civilization)s$/i, '$1').split(/([\s-])/).map(word => properNames.test(word) ? word : word.toLowerCase()).join('');
}

function withArticle(text) {
	return (/^([aeiou]|(RPG|MMO|MMORPG)\b)/i.test(text) ? 'an ' : 'a ') + text;
}

function words(name) {
	const value = idea[name];
	if (name === 'genre') return lower(/game/i.test(value) ? value : value + ' game');
	if (name === 'mechanic1' || name === 'mechanic2') return lower(value);
	if (name === 'objective') return lower(value.replace('{theme}', lower(idea.theme)));
	return lower(value);
}

function place() {
	const text = words('setting');
	return /(Egypt|London|deep space|islands|ruins)$/.test(text) ? text : withArticle(text);
}

// The sentence as plain text and parts: [text] or [text, part name].
function sentence() {
	const pieces = gameIdeas[idea.template].split(/(\{[^}]+\})/).filter(Boolean).map(piece => {
		if (piece[0] !== '{') return [piece];
		const token = piece.slice(1, -1);
		if (token === 'place') return [place(), 'setting'];
		const name = token.replace(/^a /, '');
		return [token.startsWith('a ') ? withArticle(words(name)) : words(name), name];
	});
	pieces[0][0] = pieces[0][0][0].toUpperCase() + pieces[0][0].slice(1);
	return pieces;
}

function plainText() {
	return sentence().map(piece => piece[0]).join('') + '.';
}

function typeName() {
	return /game/i.test(idea.genre) ? idea.genre : idea.genre + ' game';
}

function details() {
	return [
		['Genre', idea.genre],
		['Setting', idea.setting],
		['Core mechanics', `${idea.mechanic1} & ${idea.mechanic2}`],
		['Target platform', idea.platform]
	];
}

/* ---------- Rolling ---------- */
function roll(name, not = []) {
	const options = pools[name].filter(value => !not.includes(value));
	return options[Math.floor(Math.random() * options.length)];
}

function generateGameIdea() {
	const next = { template: Math.floor(Math.random() * gameIdeas.length) };
	for (const name in pools) {
		const limit = picks.find(pick => pick.dataset.pick === name)?.value;
		next[name] = limit || roll(name, name === 'mechanic2' ? [next.mechanic1] : []);
	}
	// A chosen theme or setting should be seen, so use a sentence that has it.
	const wanted = picks.filter(pick => pick.value && /theme|setting/.test(pick.dataset.pick)).map(pick => pick.dataset.pick === 'theme' ? '{a theme}' : '{place}');
	const fitting = gameIdeas.map((text, index) => index).filter(index => wanted.every(token => gameIdeas[index].includes(token)));
	next.template = fitting[Math.floor(Math.random() * fitting.length)];
	showIdea(next);
}

function swapPart(name) {
	const taken = [idea[name]];
	if (name === 'mechanic1') taken.push(idea.mechanic2);
	if (name === 'mechanic2') taken.push(idea.mechanic1);
	showIdea({ ...idea, [name]: roll(name, taken) }, name);
	ideaText.querySelector(`[data-part="${name}"]`).focus({ preventScroll: true });
}

function sameIdea(a, b) {
	return Object.keys(a).every(key => a[key] === b[key]);
}

function showIdea(next, changed = null) {
	idea = next;
	if (!recent.some(item => sameIdea(item, idea))) recent = [idea, ...recent].slice(0, 30);
	ideaText.replaceChildren(...sentence().map(([text, name]) => {
		if (!name) return text;
		const part = document.createElement('span');
		part.className = 'idea-part' + (!changed || changed === name ? ' new' : '');
		part.dataset.part = name;
		part.role = 'button';
		part.tabIndex = 0;
		part.title = 'Swap this part';
		part.textContent = text;
		return part;
	}), '.');
	ideaType.textContent = typeName();
	ideaDetails.replaceChildren(...details().map(([label, value]) => {
		const li = document.createElement('li');
		const name = document.createElement('b');
		name.textContent = label;
		li.append(name, value);
		return li;
	}));
	byId('status').textContent = 'Click a highlighted part to swap it.';
	byId('status').dataset.tone = '';
	document.querySelector('.ideas .tool-canvas').scrollTop = 0;
	renderLists();
}

/* ---------- Recent and saved ideas ---------- */
function renderLists() {
	const isSaved = saved.some(item => sameIdea(item, idea));
	const saveButton = byId('saveButton');
	saveButton.setAttribute('aria-pressed', String(isSaved));
	saveButton.setAttribute('aria-label', isSaved ? 'Saved, click to remove' : 'Save');
	saveButton.querySelector('.bi').className = 'bi ' + (isSaved ? 'bi-bookmark-fill' : 'bi-bookmark');
	saveButton.querySelector('span').textContent = isSaved ? 'Saved' : 'Save';
	document.querySelectorAll('[data-list]').forEach(tab => {
		tab.setAttribute('aria-pressed', String(tab.dataset.list === listName));
		if (tab.dataset.list === 'saved') tab.textContent = saved.length ? `Saved (${saved.length})` : 'Saved';
	});
	const current = idea;
	byId('ideaList').replaceChildren(...(listName === 'saved' ? saved : recent).map(item => {
		const li = document.createElement('li');
		if (sameIdea(item, current)) li.setAttribute('aria-current', 'true');
		const open = document.createElement('button');
		open.type = 'button';
		idea = item;
		open.textContent = plainText();
		open.addEventListener('click', () => showIdea(item));
		li.append(open);
		if (listName === 'saved') {
			const remove = document.createElement('button');
			remove.type = 'button';
			remove.className = 'ghost small icon';
			remove.title = 'Remove from saved';
			remove.setAttribute('aria-label', remove.title);
			remove.innerHTML = '<i class="bi bi-trash" aria-hidden="true"></i>';
			remove.addEventListener('click', () => setSaved(saved.filter(other => other !== item)));
			li.append(remove);
		}
		return li;
	}));
	idea = current;
	byId('listHint').textContent = listName === 'saved' && !saved.length ? 'Nothing saved yet. Save keeps an idea in this browser.' : '';
}

function setSaved(list) {
	saved = list;
	try {
		localStorage.setItem(savedKey, JSON.stringify(saved));
	} catch {
		report('The browser did not let this page save. Copy the idea instead.', 'error');
	}
	renderLists();
}

function report(text, tone = '') {
	byId('status').textContent = text;
	byId('status').dataset.tone = tone;
}

byId('saveButton').addEventListener('click', () => {
	const isSaved = saved.some(item => sameIdea(item, idea));
	setSaved(isSaved ? saved.filter(item => !sameIdea(item, idea)) : [idea, ...saved]);
});

byId('copyButton').addEventListener('click', async () => {
	const text = [plainText(), '', ...details().map(([label, value]) => `${label}: ${value}`)].join('\n');
	try {
		await navigator.clipboard.writeText(text);
		report('Idea copied.', 'success');
	} catch {
		getSelection().selectAllChildren(document.querySelector('.game-idea'));
		report('Copying was blocked. The idea is selected: press Ctrl+C.', 'error');
	}
});

document.querySelectorAll('[data-list]').forEach(tab => tab.addEventListener('click', () => {
	listName = tab.dataset.list;
	renderLists();
}));

picks.forEach(pick => {
	const any = { genre: 'Any', theme: 'Any', setting: 'Any', mechanic1: 'Any', platform: 'Any' }[pick.dataset.pick];
	const values = pick.dataset.pick === 'platform' ? platforms : [...pools[pick.dataset.pick]].sort((a, b) => a.localeCompare(b));
	pick.append(new Option(any, ''), ...values.map(value => new Option(value, value)));
	pick.addEventListener('change', generateGameIdea);
});

byId('generateBtn').addEventListener('click', generateGameIdea);
ideaText.addEventListener('click', event => {
	const part = event.target.closest('[data-part]');
	if (part) swapPart(part.dataset.part);
});
document.addEventListener('keydown', event => {
	if ((event.key !== ' ' && event.key !== 'Enter') || event.repeat) return;
	const part = event.target.closest('[data-part]');
	if (!part && event.target.closest('button, select, summary, a')) return;
	event.preventDefault();
	if (part) swapPart(part.dataset.part);
	else generateGameIdea();
});

function describeCurrentAssets() {
	const payload = {
		idea: plainText(),
		type: typeName(),
		details: details().map(([label, value]) => `${label}: ${value}`)
	};
	const text = JSON.stringify(payload, null, 2);
	return [{
		kind: 'text',
		title: 'Game Idea JSON',
		fileName: 'game-idea.json',
		mimeType: 'application/json',
		textContent: text,
		previewKind: 'text',
		previewText: text,
		sourceDetail: 'Generated game idea prompt data.',
		metadata: { sourceTool: 'game-idea-generator', resourceFormat: 'game-idea-json' }
	}];
}

window.__urageToolDescribeCurrentAssets = describeCurrentAssets;
window.__urageToolDescribeCurrentAsset = () => describeCurrentAssets()[0] || null;

generateGameIdea();
