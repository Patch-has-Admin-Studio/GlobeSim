# GlobeSim player guide

[Setup](../README.md) · [Council](#running-a-country) · [Trade](#trade-routes-public-works-and-industry) · [War](#field-armies-and-peace-terms) · [Exploration](#expeditions-languages-and-frontier-science) · [Diplomacy](#diplomacy-and-the-colonies) · [History](#following-and-documentaries) · [Daily life](#residents-industry-and-wildlife) · [Divine powers](#terrain-studio-and-directed-interventions) · [Space](#research-and-spaceflight)

## Your first session

Open the observatory and choose **Settlements**. Pick a band, then choose **Visit ground**. Return to orbit with **◎** and compare a coastal settlement with one high in the mountains. The opening world has no established trade network or wars yet. Switch back to the globe and open **Council → State** to see who governs the selected town and what they can spend.

New Docker Compose worlds start paused. In **Legacy**, select any milestones you want to pause at. Choose **1×** to start. At this rate, a week covers 1,750 years and two weeks cover 3,500. A saved world resumes at its saved speed. The live simulation keeps running when you close the tab.

## Playing on a phone

For optional private access, see the [setup guide](../README.md#playing-on-a-phone). Once connected, open the game in Safari. On iPhone, use Share → Add to Home Screen for a shortcut.

Drag to turn the globe or pan on the ground. Pinch the scene to zoom or use the plus and minus buttons. Swipe the middle of the bottom toolbar sideways for Timeline, Following, Encyclopedia, Legacy and Orbit. The lower sheet scrolls vertically, with a close button at the top. Turn the phone sideways for a side panel. Switch back from another app to reconnect to the running simulation. The client never automatically retries an intervention.

## What to watch

### Territory and moving fronts

Open **Council → Territory** to see what your country wants, where it is sending workers and which roads connect its farms, timber camps, mines and forts. Pick a district to find its sponsoring town. Surveys run every six years. After 36 years of isolation a district can disappear or form an independent settlement. Industrial shortages can prompt an access request, a paid shipment, pressure, a raid or war. The world survey counts land above sea level warmer than −8 °C. Local administration also depends on control and supply.

**Divine powers** explains each intervention. Select a target on the globe, choose a power and review the projected changes. A preview leaves the running world untouched. If the year changes, preview again. **Guide migration** moves up to 10% of the origin's population along an open route, with a limit of 2,400 settlers and at least 64 residents left behind. **Sponsor frontier**, **Mediate claim** and **Safe passage** influence expansion without starting a war.

Open **Wars**, choose a campaign and select **Enter battlefield**. Gold marks the moving front, pale dashes trace its original course and hatching marks occupied regions. An expedition without a shared land border follows its approach route. Pick a sector, then a quarter or a battalion. The three wing totals show where troops are assigned. Different generations of equipment can fight together while factories deliver replacements. Training, ammunition, fuel, terrain and supplies influence the result.

**Replay** and its speed control affect just this viewer. Drag the year slider and select Q1–Q4 to inspect losses. Use **Return to live** to give orders. Select an army, a battalion and a destination. **Send** posts that battalion and **Set objective** concentrates a share of the army. **Restore command** clears your orders for that side. Watch production losses in **Council → Military** and check **Wars** for the diplomatic effects of recent peace terms.

Older worlds keep their existing territory and expand at the same pace as new worlds. The server starts recording traffic and unit rosters on the next simulated year. Earlier campaign reports retain the level of detail recorded at the time.

In the battlefield panel choose a battalion, company, platoon and section. **Section history** shows up to 120 years of service in that campaign, including the strength of its parent battalion. Each battalion has five companies of up to 120, four platoons per company and three sections of ten per platoon. The server tracks positions in the formation and quarterly losses. A replacement can fill an empty position. Individual soldiers have no persistent identities.

**Commander’s view** compares the commander's estimate with the enemy's actual strength at deployment. **Supply and replacements** lists columns, stores, travel time and arrivals. Reinforcements reduce the workers available at home while traveling. A blocked column can be recalled. Commander decisions and combat continue with the viewer closed.

### Roads and transport

1. Open the map menu at the bottom of the globe, usually **Political**, and choose **Transport**. Zoom in to distinguish trails, roads, railway tracks, bridges and ports. Red means demand exceeds capacity. Select **Follow a shipment** for examples of the traffic active this year.
2. Tap a stretch of road or a **Busy links** entry. A load is a unit of yearly transport demand. A crossing carrying 120 loads against capacity of 80 is at 150%. Its report separates trade, rural deliveries, military demand and the backlog carried over from last year.
3. Choose a trip to highlight the whole path in turquoise. Select any link along the journey to inspect its traffic. The report flags a planned trade detour if the next route differs from the recorded path. Effective distance accounts for travel difficulty. Check **Public works** to see which upgrades a town can afford.
4. In a developed town with a land connection, expand **Transport** and choose **View approaches** to see where roads and tracks meet the street network. The simulation calculates routes and capacity between regions. The viewer fits the bends within each region to local terrain. Moving vehicles illustrate traffic volume.

Farms, firms, merchants, armies and replacement columns share capacity. Crowding slows deliveries and can divert traffic next year. Towns prioritize crowded routes and can fund nearby domestic roads without a trade deal. Well-connected junctions attract settlement and help support larger towns. Pressure at a contested crossing can become a cause of war, and occupation reduces the crossing's capacity.

### Running a country

Select a living settlement, then choose **Council** on the bottom toolbar or **Open council** in the town panel. Check the flag, country and town at the top. **Change settlement** keeps the current tab open so you can compare two places. The toolbar Council manages a country and its towns. For treaty offers and mediation, use **Diplomacy → Council**.

A useful first experiment is to follow a province through a tax change. In **State → Provinces & capital**, pick a town without a star. Note its loyalty, payment and grant. Open **Budget & constitution**, change the tax rate or spending priority, then let several years pass. Compare the town's figures with the capital's. Live orders can change the world even while time is paused.

| Council tab | What to try |
| --- | --- |
| **State** | Set taxes, change the charter, give a province autonomy or resolve a contested succession. |
| **Economy** | Follow a railway, check who controls a strait and inspect fuel, power and import dependence. |
| **Military** | Raise divisions, escort a sea route or choose the terms to seek in a war. |
| **Explore** | Launch an expedition, compare dialects and inherited traits, or choose a frontier research field. |
| **Heritage** | Trace a settlement family, find a lost town or recover a displaced artifact. |
| **Gazette** | Play a tour of recent events or download a history of the world. |

#### Government and provincial loyalty

- **Budget & constitution** changes taxes in four-point steps. The national treasury receives levies and distributes grants. **Relief** adds to local treasuries and reduces grievances, **Public works** improves infrastructure, **Schools** encourages knowledge sharing and **Defense** strengthens fortifications. To build a particular railway or bridge, use **Economy → Public works**.
- **Customary** and **Crown** governments follow the capital's ruler. **Republic** and **Federation** hold elections every eight years. Town leaders contribute votes weighted by population. The largest town backing the winning bloc supplies the national leader. The winning bloc sets the spending priority. A change of charter brings the next review forward to the following year.
- In a province, loyalty below 30% advances the secession meter. Recovery reduces it. At ten steps the province can break away, potentially starting a civil war. **Grant autonomy** halves its levy and helps loyalty. If a governor contests the succession, **Negotiate** costs one treasury unit and must be used before the six-year deadline.
- In **Marriages, claims & union**, a royal marriage improves relations for 60 years. **Press claim** opens a 50-year dispute over an actual shared land frontier. **Renounce claim** clears it. **Unite** requires two allies at peace with at least 45 trust. It transfers the partner's inhabited towns and treasury into a federation under the selected country's capital.

### Trade routes, public works and industry

Open **Council → Economy** and zoom out. Gold lines mark improved land links, blue dashes mark shipping lanes, pale tracks mark rail and green dashes mark power links. Red identifies damage or closed crossings. Trains and ships illustrate active routes. For cargo amounts and delivery years, open the freight records.

1. In **Public works**, choose a partner with an open route. Projects spend the selected town's wealth and materials. A merchant company can cofund a foreign connection and earn freight charges. Towns also consider improvements on their own every ten years.
2. Start with a timber road. A river bridge needs ore smelting. A railway needs an existing road, steam power and steel. **Build grid** needs electricity and steel. For a sea route, discover sailing and build a merchant port at either end. A canal needs steam power, steel and a controlled strip of land between two inlets. It improves an existing route without reshaping the terrain.
3. Open **Diplomacy → Relations → Trace** to compare travel effort, fees and military access. A closed crossing can force a detour. A sabotaged bridge takes eight years to repair. Floods can destroy a land connection.

#### Who controls passage?

The third country controlling a land crossing can restrict transit. At a narrow strait, an operating port gives its shore priority, then population breaks the tie. **Strategic crossings** lets the controlling country seal or reopen a pass, strait, bridge or canal. A seal applies to through traffic. The endpoint countries retain access to their own territory.

In **Transit and military access**, the selected country is the host. Pick a visiting country and set a rule for 50 years. **Army access** permits its troops and waives its fee. **Open transit** waives the fee. **Civilian only** bars troops. **Close transit** blocks the visitor. **Reset rules** restores the defaults. Without explicit clearance, an army generally needs the host as an ally, and the host cannot also be allied to its opponent. A merchant route may therefore be unsuitable for an invasion.

Neutral travelers normally pay 4%, rivals 12%, and allies and free-trade partners zero. **Raise tolls** sets 18%. Each transit country charges once per consignment using the average of the two partners' rates. Receipts reach its treasury the following year. War, sanctions or a closed crossing can interrupt trade.

#### Follow a resource from mine to factory

- **Energy and manufacturing** tracks production, inventories, suppliers and import dependence. Oil, coal, copper, uranium and rare earth deposits can run out. Conquest transfers the remaining deposit. Oil becomes fuel. Copper and rare earths produce components, which combine with steel to make machinery.
- Coal, fuel, uranium and local renewables supply power. Linked towns pool generation and demand each year. Sharing electricity across a national border requires an alliance or free trade.
- **Industrial freight** shows consignments and payments held until delivery. Each active route can dispatch one priority industrial cargo a year. A closure may force a return and refund. **Currencies and resource markets** shows exchange rates and countries extracting over half the world's supply of a resource. A dominant supplier can charge an export premium. A critical shortage during an embargo can increase the risk of war.
- For ordinary food, timber and other bulk goods, use the town's **Supply chains** and **Supply ledger**. They use local prices. Currency exchange applies to strategic industrial shipments.

### Expeditions, languages and frontier science

In **Council → Explore**, choose a town with access to the sea, sailing, at least 2,000 people, a food level of at least 0.65, one unit of wealth and an open harbor. **Launch expedition** selects an unoccupied shore within range. Navigation and steam power increase the search range. Each town can have one expedition at sea.

The captain takes one tenth of the town's population, with a minimum of 600 and a maximum of 5,000. These people leave the town immediately and count toward the world population at sea. Follow their route and expected landfall year on **Explore**. If the destination floods, another town occupies it or the sea route becomes dry land, the expedition seeks a safe harbor. Without a surviving refuge it can be lost.

- **Language & adaptation** shows the settlement family, dialect, divergence and nine inherited traits. Isolation increases divergence and trade can reduce it. The trait panel samples population-weighted averages every five years. First trading contact between countries is recorded separately from diplomatic contact.
- **Domestication** follows local wild plants and animals. Crop and herd progress improves food yields. With sufficient local stock, spend one unit of town wealth to add up to 25 percentage points. New settlements can inherit breeding knowledge.
- After **Synthetic ecosystems**, each town can complete four projects in each of three fields. **Ecology** improves harvests and reduces pollution. **Fabrication** adds wealth. **Signals** improves intelligence. Changing fields discards work on the unfinished project and preserves completed ones. Finishing a field records a world wonder and the town can move on to another field.

### Heritage and the Gazette

**Council → Heritage** lists related towns, including overland branches, overseas settlements and ruins. Select **Archaeological sites** to visit an abandoned town. To recover a relic, switch to a living settlement on the same or an adjacent region and choose **Excavate nearby**. The relic must still be at its original site and unexcavated. **Collection & provenance** records its origin, keeper and transfer year. **Return artifact** sends an eligible displaced relic back to its living home town.

**Council → Gazette** selects up to 15 reports from recent records. Switch between world and national editions, select a headline or use **Play film** to visit the locations. **Earlier here** gives context from that region within the preceding 40 years. In the live world, **Download world history** saves a Markdown book of selected events by period. Use **Encyclopedia** to search for individual events omitted from the book.

### Diplomacy and the colonies

- **Diplomacy → Explore sample** opens a read-only year 2,450 capture from an accelerated test world. Start with Kasenna, whose capital is Kelal. It has both a war and a proxy sponsor. Explore the network, select a neighboring nation or switch to Globe. The diagram prioritizes nearby relationships in the network. Use the full list for less prominent ties. **Wars → Eldarae × Ithavir → Enter battlefield** opens one of five recorded campaigns in this sample. **Return to live** leaves your world clock at its current setting.
- A star marks each **capital**. A town's **Allegiance** names its country. In a provincial town, select the capital link to go there. The founding town keeps the seat even if another town grows larger. If it falls or empties out, the largest surviving town takes over. The original seat returns if the country recovers its inhabited founding town. Countries keep their names through these changes. Older records can still use the founding town's name.
- Open **Diplomacy → Relations → Neighbors**. **Shared border** means the two countries meet along a land frontier on the political map. A neutral gap, another country or a strait can separate close towns. **Nearby** lists other communities within reach of messengers. Each side seeks up to three of these additional contacts. Radio can also connect distant governments.
- Choose **Trace** beside a neighbor. Diamonds mark where the selected route crosses a national border. The town pair represents the easiest connection found between the two sides, which can differ from the capital pair. The white lines on the political map, the crossing markers and diplomatic contact all use the same control data.
- Compare **Direct** (great-circle distance), **By route** (distance along the path) and **Effective** (equivalent effort on ordinary ground). A longer path through a pass can cost less than crossing a ridge. The percentages show how that particular path would change physical contact, cargo capacity and an attacking force’s supply. Active trade and war also depend on political decisions, stocks and military conditions.
- In **Explore sample**, select **Erdaina** and trace **Doredor** to see a mountain journey across three frontiers. Select **Narakar** and trace **Osteron** for a river crossing. Select **Eldune** and trace **Nadavir** for a sea voyage. The example uses the archived year 2,450 terrain and settlements. Its recorded events predate the routing rules.
- Use **Talks** on a neighbor in the live world to open **Diplomacy → Council** with that nation selected. A new contact shows estimated trust until the governments establish a relationship. Every ten years, neighboring clans can form ties even without trade. Shared beliefs can help talks, while hunger, feuds and competing claims can lead to a rivalry or frontier war. A shared border guarantees contact and leaves the outcome to the two sides.
- **Relations** also shows wars, sponsors, allies and treaty partners. On the globe, select a capital label or use the nation picker. **Power** ranks aggregate economic and military strength. **History** pages through treaty and conflict records. Secret pacts are visible to you as observer. The sample has a short history for each nation.
- In the live **Diplomacy → Council** panel, choose a counterpart. Propose an alliance or offer peace, including a province when eligible. A reply takes two years. Divine orders such as mediation and alliance are immediate. Each national pair has one main bilateral relationship at a time. International assemblies and customs unions can overlap those ties. Enemies lose direct exchange. Defenders may levy allied troops, and proxy sponsors can spend wealth to support campaigns.
- Trade and radio can also bring more distant nations into contact. Shared beliefs, leaders, conflicts and trade influence decisions. Watch for betrayals, arms races, sanctions, collective defense, independence or an assembly vote. Protectorates, puppets and vassals pay tribute. Choose related event types under Legacy to pause automatically.
- Select **Colonies** in Diplomacy. Compare the Allegiance, Commerce and Conflict maps. Use the colony picker for closely spaced markers. Founding governments extract resources and influence loyalty. A colony can rebel, become independent, develop a government, trade, face piracy, fight another colony or enter a federation. Each site has at most one direct ally, freight partner and opponent at a time. Federations can have multiple members. Live interventions include taxation, autonomy, independence, trade and blockades.
- The campaign simulation resolves each year. The tactical display shows three fronts, allied contributions and proxy aid. Colonial fighting uses aggregate population, defenses, stocks and allies. A sample or replay never accepts diplomatic orders.

### Landscape and cities

At globe scale, watch cloud shadows, seasonal color, reefs and river branches. Zoom into a highland river to see a valley, layered cliffs and a waterfall. On a settled plain, look for field boundaries, woodlots, bridge approaches and streets that curve with the river. The terrain and local map blend as you zoom. Snow settles on slopes, roofs and treetops. The visual season follows the globe animation clock and hemisphere, so scenery can change while the simulation is paused.

A civic flag uses the country's colors. In capitals large enough for a public square, look for one of six national monuments. Compare homes near the old center with the stepped towers, skybridges, terraces and roof gardens of a mature city. A local temple reflects the town's creed. Trade and ties to other towns in the country can bring different roof shapes, pigments and decorative motifs to the same neighborhood.

**Visit ground** after a conflict. Damaged lots show broken walls and debris, and active fires can rise from them. Teal scaffolding marks repairs and ochre marks new construction. A sample of building work and demolition animates when you arrive. **Daily life** gives the town totals. An abandoned town can leave walls, columns and foundations to visit through **Council → Heritage**.

The browser builds the selected district on demand. Touch devices draw fewer blocks, trees, terrain samples and particles, reduce shadow resolution and cap rendering at 30 frames per second.

## Observing a civilization

### Terrain studio and directed interventions

- Select a region, then open **Divine powers → Terrain studio**. Click to add a point or hold Shift while dragging. Choose up to 32 centers and a radius of zero to five neighboring rings. Soft edges taper toward the outside. Overlapping areas get the strongest dose once. Undo or clear points before applying.
- **Raise** and **Lower** move the center by 20 to 2,000 metres. Use **River** or **Drain** to change water access and rainfall. **Rain** and **Dry** adjust moisture directly. **Forest**, **Clear**, **Wildlife** and **Ore** affect local food webs and resources. Rivers mark regional water access. They do not simulate a continuous flow downhill.
- Gold marks centers, mint marks other affected regions and red marks land that would disappear. Review the settlement and casualty forecast before confirming. **Apply changes is permanent**. If another command or year changes the world, the server rejects the stale preview.
- In **Divine powers**, choose another settlement for a war or a relief shipment. Relief transfers a quarter of local food and timber stocks immediately. War requires different national allegiances and both settlements must be available. The coastal, plains and alpine trait interventions raise three inherited traits by ten percentage points, capped at 100%.

### Following and documentaries

- **Following → Arana and the sea** plays ten chapters from a separate simulation. Jump to the seventh chapter, a flood in year 364. Switch between years 360 and 365 and compare immediate losses with population and housing on the two maps. This read-only example uses the original planet layout and recorded terrain at settlement locations. Your live clock runs independently.
- Select a settlement and open **City film**, **Nation film**, **Ruling family** or **Follow ruler**. Choose **＋ Follow** to keep a shortcut on this browser. The house selector includes retired dynasties. Select a ruler to see memories, parentage and events during that reign. Family films cover local events from the first to last recorded reign, including gaps in power. Nation films follow allegiance at the time of each event.
- **Daily life → select a resident → Personal record & family** follows recorded individuals until death or grouping. Parent links describe the model’s population units. They are not a complete genealogy. Reopening a record never substitutes a representative of a later population group for the original person.
- **Following → World highlights** and **While away → Watch highlights** select up to 18 events across the interval, prioritizing turning points. Expand the date range to filter by topic and years. Play, scrub, step through chapters, or switch between ground and map. Use **Return to live** to resume interventions.
- **Timeline** saves a map every five years, on **Bookmark now** and at first recorded milestones. These include named discoveries, first contact, landfall, domestication, royal marriage, succession crisis, union, archaeology and world wonders. Saving another map in the same year replaces that year's frame. **Legacy** separately controls which events pause time.
- Choose a map or event to visit the latest saved frame at or before its date. Compare disaster maps before and after an event when both are available. Immediate casualties, damage and wealth are recorded separately from map dates. New map frames include terrain, national and provincial records, transport, expeditions and armed forces. Older frames may use the current terrain. Campaigns have separate annual records, including their final year. The menu lists up to 120 recent campaigns.
- Use the year slider or select a bookmark to enter replay. Open **Council** on a map with national records to compare a province or industry across years. Under **Recorded campaigns**, select a war to follow the annual positions. Playback is read-only. Pause the live world first if you want its clock to stop. Choose **Back to live** in Timeline or **Return to live** in the viewer to resume control.

### Research and spaceflight

- Choose **Settlements → Arana → Research**. Leaders weigh geography, shortages, infrastructure, and personal priorities. Basic discoveries unlock 20 projects across five fields. The first field to complete three projects gives that settlement a permanent specialty. Trade partners can teach discoveries or contribute to an active project.
- Prioritize a field for 100 annual ticks. **Research policy** includes Open science and Seal research, which affect outgoing ideas for 100 years. **Local priorities** returns control to the settlement. **Eureka** grants a discovery. Prioritizing a field changes the odds of related discoveries. It cannot skip the requirements for a project.
- Steam power introduces mechanization. Robots and autonomous industry raise the automation ceiling. Automated production needs infrastructure and maintenance spending. Retraining eases disruption to wages and public order for 50 years. Active AI laboratories require knowledge of AI, university staff and working infrastructure. Workshops switch to a robotic assembly line at 30% automation.
- **Orbit → Explore sample colonies** loads a separate read-only snapshot from year 2,450. Pick a destination and a settlement. Drag to turn it and scroll to zoom. Exit the sample from the system map or select Orbit again. The live clock runs independently.
- Launch sites set aside steel, fund missions from local wealth, and send actual residents and food on each settlement flight. Travel takes one to six years. A healthy orbital settlement enables a lunar base. Probes and a lunar base enable Mars. Autonomous industry, advanced freight and a Martian settlement enable the asteroid belt. Population includes crews in transit and residents off Earth.
- Colonies need food and replacement parts. Solar storms damage equipment. Disrupted launch sites and blockades can cut supply lines. Healthy mining sites return surplus metal. **Prioritize aid** raises the home city's shipment limits for 20 years. Local supplies and route availability still matter. A lost settlement may be founded again after 40 years.
- **Legacy** can pause at the first industrial revolution, automation milestone, satellite launch, colony, planetfall, expedition or colony loss. The historical atlas stores off-world reports with each new map.

### Dynasties and war

- Open **Wars → Watch sample battle** to inspect a recorded conflict between Pelis and Lorune. Choose Replay, use the year slider or click a troop counter. This seven-frame example comes from a separate run. Your world clock keeps its current setting.
- Open **Settlements → Arana → Government → Dynasty & rivals**. Explore the current house, succession, rival and memories. New reigns persist in SQLite after the most recent six leave the council, with 24 entries per page. Older saves begin their detailed archive at the upgrade.
- **Stir rivalry** starts a challenge due three years later. Expose the plot or wait to see whether the challenger prevails, fails or loses the opportunity in an earlier succession. Back reform to increase support for a religious or political movement. Under **Legacy** you can pause at the first conspiracy, assassination, cultural revolution or encirclement.
- A conquest generates local resistance and a feud with the victor. Resistance can disrupt transport and trade. The feud fades over 180 years and increases the risk of another war between those settlements if they belong to different nations. Amnesty reduces resistance and clears the local feud.
- Choose an active war and **Enter battlefield**. Scroll to zoom and drag to pan. Follow a sector by clicking a counter. The field shows three formations per side. Technology and equipment enable armor and aircraft. A naval crossing requires the invader to know sailing. An army without a supply route holds position and can withdraw without taking territory. Each general favors a tactical approach. Losing both flanks can isolate the center. Pushing two fronts close to a base starts a siege, damaging defenses and restricting supplies. Apply orders from the latest live year. Historical frames are read-only. Older recordings retain the strategic map.
- The battlefield illustrates annual results. The simulation records formation strengths, front positions, supply, losses, convoy progress and settlement effects. Individual models, shots and terrain within a sector are illustrative. Older recordings can lack formation positions.

#### Field armies and peace terms

In **Council → Military**, zoom out to see bases, deployments and convoys. Crossed rectangles mark divisions, ship symbols mark fleets and diamonds mark food convoys. Dashed gold circles identify towns covered by a demilitarized zone.

1. In **Council → Military**, choose a town with at least 80 residents and use **Muster army** to raise three divisions. Their personnel remain in the resident census until casualties occur. **Deploy a division** sends a formation to a domestic or allied town. Garrison support begins on arrival. **Recall deployments** brings units home.
2. Build **Depots** for food and faster supply, **Arsenals** for equipment and **Shipyards** for fleets. These facilities have three levels. Military works draw on national funds and local tools. A shipyard needs sailing and a port. Launch a fleet and use **Protect shipping** to assign an escort to an active sea route.
3. In a campaign, follow a division from its town to the gold front marker. Diamonds indicate food convoys. A front engages when forces reach it. Supply, interception, fatigue, trenches, artillery, garrisons and naval control affect the result. **Dig in** builds trenches. **Bombard** uses tools and artillery. Fleets can attempt a **Landing** with naval superiority or **Interdict** enemy shipping.
4. Set a **War aim** for victory. Choose **Annex** to take the opposing town, or pursue resources, reparations, regime change or a buffer zone. Under **Negotiate peace**, offer a 25-year demilitarized zone, payments over ten years or the selected noncapital town. Switch to the other side to accept or reject pending terms. A reply is due within two years. Accepted terms take effect on the next annual step.

Active campaigns have a route-dependent time limit of 32–56 years. Breakthroughs, losses, exhaustion or negotiation can end them earlier. An invasion that remains blocked stands down after five campaign years. The military panel reports losses and occupation. Memorials represent cumulative military deaths.

### Residents, industry and wildlife

- Pick **Settlements → Arana → Supply chains → Fishing harbor**. Follow a fisher to see their route between a home, the pier, a food stop and the community hall. **Daily life** also lists residents by neighborhood. You can run a visual day or jump to a specific activity while the world stays paused. Output is zero until the first annual production cycle.
- In **Supply chains**, select a site or click its clearing on the ground. Timber camps occupy woodland edges, ore comes from exposed seams, and farms use rivers when available. Coastal settlements can have piers, evaporation ponds and shipyards. Activity at these sites depends on staffing, supplies and the environment. Use **Supply ledger** to inspect costs, waste, local stocks and previous deliveries.
- Open **Supply chains** to see the three merchant houses, the price index over the last 32 years and the share of supplies coming from imports. Bulk shipping starts at one year. Add a year for each 480 km of effective distance, up to six extra years. Bulk cargo at sea takes one additional year if either town has less than 90% infrastructure. The cargo leaves the seller immediately. The buyer can use it after delivery. Free trade waives tariffs for 50 years on eligible routes. Price shocks and declining sales can trigger a credit crash. Businesses can fail and reopen under successors.
- **Daily life** reports construction, vacancies, reuse and congestion. The transit intervention helps workers travel for 80 years. Crowding slows production. The service and income indices describe four modeled neighborhoods.
- **Food web** shows local canopy, forage, prey and predators, their climate preferences and local varieties. Populations can disappear and return from other suitable regions. Nature reserves reduce fishing and logging for 100 years. Rewilding replenishes local populations. Inhabited regions update annually. Other regions update on a staggered 24-year schedule.

### Buildings, government and history

- Choose **Settlements → Architecture**, then pick a building type to center the camera on it. Use **Q** and **E** or the turn buttons to look around. **Next type** cycles through working facilities and damaged sites. **District view** restores the wider view. You can also click a building on the ground.
- Compare the roofs of Arana, Corel and Galam at the start. The ten local building traditions draw on founding lineage, dialect, habitat and rainfall. Local resources affect the material. Adaptation changes coastal platform heights, mountain roof pitch and planting. Roof and trim colors evolve as cultures change. The forms are procedural interpretations of the simulation.
- **City story** picks up to 18 chapters across the settlement's life. Look for construction, loss of housing, breakthroughs and rebuilding. **Supply ledger → Fund repairs** gives the city a reconstruction mandate for up to 25 years. Repairs use available timber and treasury funds. A new mandate can replace it.
- In **Wars**, watch the three front bars. Each year a flank order moves one eighth of the center toward that flank. **Reinforce center** draws one sixth from each flank. **Balanced** stops new transfers. The slider uses recorded strengths on the map and bars where available. The side panels describe the current campaign year. New campaign recordings include damage, food and housing on the home front. Realm totals in historical playback use the starting atlas frame.

### Reading the map and clock

- The default seed 721 creates 18 bands of 64 people with identical starting traits. At 250 years per day a year takes 345.6 seconds. Pause or choose 1×, 10× or 50×. Closing the browser leaves the server running. Stopping the service freezes time and discards any partial year.
- Drag the planet and use the wheel to zoom. Select a label or use **Settlements**. Select **Visit ground** to descend, then click a building for citywide occupancy and staffing. Drag to pan. The circular button returns to orbit.
- Population and trade expand territorial reach. Damage shrinks it. Control spreads over connected land, slows on steep slopes and at river crossings, and stops at sea. Armies can occupy land along a campaign route. A captured town can change the frontier. Maps recorded before these rules retain their original border display.
- Gold and blue dotted trails show trade over land and routes using the sea. The simulation ranks partners by the cost of traversing adjacent regions. Each town seeks three partners. Either side can initiate a link. Select a town and scroll to **Trade & supply** to see deliveries and their route costs. Trade partners and diplomacy update every ten years. Shipments and campaigns advance annually.
- Low river valleys make travel easier. Steel and infrastructure reduce the cost of river crossings. Tunnels and avalanche barriers help in mountains. Either trading partner can supply ships. Navigation, steam power and engines reduce sea costs. Troops need their own transport and can seek an overland detour.
- Terrain changes, sanctions and transit restrictions can close routes. If a shipment cannot reach its destination, it can return to the sender. Check **Council → Economy → Transit and military access** for the rules imposed by third countries. Earlier recordings that lack waypoints show direct lines.
- Open **Political** for 17 map layers. Follow migration, unrest, faith or military readiness across borders. Use the display options to switch lighting, weather and route visibility.
- Inspect a settlement to compare its workers, housing and schools with its supply chain. Check the leader's character, party, rivals and predecessors. Look in **Encyclopedia** for related stories.
- **Wars** opens active campaigns. Blue and red counters show the strength of each wing. Supplies depend on food, open routes, blockades and reinforcements. Compare casualties, weather, equipment and readiness. Orders affect subsequent combat. For a recorded campaign with year-by-year strengths, use **Timeline**.
- Select a region and open **Divine powers**. Raise or lower land by 500 metres. Use **People** to restart after extinction. **Eureka** grants a discovery. **Conflict** starts a campaign with the nearest available foreign rival. **Rival claim** increases local war risk for 80 years. **Blockade** restricts trade for 30 years. **Ceasefire** stops local fighting for 100 years. **Sanctuary** adds 50 years of protection and food relief.
- **While away** summarizes records since you last marked them read on this browser. Open an event to visit its region. The headline count includes individual entries from both sides of conflicts.

## Model limits

- **World size.** The planet contains 40,962 regions. Natural expansion slows above 900 inhabited settlements. Abandoned towns remain in the historical record and do not count toward that threshold. Available land, conditions and resources constrain growth.
- **Population.** Each original band starts with 64 individuals. As the population grows, the simulation groups people into households, clans and cohorts. The viewer samples up to 144 residents per town. Addresses, names and occupations can change when the simulation regroups people. The model retains lineage and traits but cannot reconstruct every person or a complete ancestry tree for every organism.
- **Time and scale.** Annual steps govern production, travel, weather, selection and ecology. Active battles resolve in four steps within each year. Buildings, fields, street traffic and individual battlefield models illustrate recorded totals. The viewer reconstructs local lots and ruins when you visit. It does not preserve the history of every building. Routes use regional terrain and territorial control. Local river bends and cliffs are visual interpretations.
- **Research and space.** The technology tree has 36 named discoveries through Synthetic ecosystems. Numbered advances can continue alongside twelve named frontier projects across three fields. Space travel uses compressed distances. A home city can establish one aggregate colony per destination. Satellite and probe counts represent cumulative launches.
- **Saved history.** Historical coverage depends on when a world began recording each feature. Earlier saves and bundled examples can lack national reports, infrastructure, military positions or terrain data. History grows on disk as the simulation runs. Monitor free space and back up the save before upgrading.
