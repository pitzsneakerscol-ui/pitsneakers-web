/**
 * La historia de cada modelo (silueta): año, quién lo diseñó y un dato. Se muestra en la ficha del par y sirve para
 * reconocer "otros colores de este modelo". Los datos se verificaron con búsqueda web el 4 y el 14 dic 2026 (Nike, Adidas,
 * GOAT, Wikipedia, Complex, Sotheby's, Highsnobiety…). Regla de la casa: aquí no entra nada que no esté comprobado;
 * si de un modelo solo se sabe el nombre, va sin año ni dato y solo agrupa colores.
 * El orden importa: lo más específico primero (SB Dunk antes que Dunk, Air Max 95 antes que Air Max 1).
 */
export interface ModelStory {
  /** Identificador de la silueta: los pares con el mismo `key` son colores del mismo modelo. */
  key: string;
  /** Nombre como se le dice al modelo. */
  name: string;
  match: RegExp;
  /** Año (o época) en que salió por primera vez. */
  since?: string;
  designer?: string;
  /** Un dato corto y comprobado. */
  fact?: string;
}

export const MODEL_STORIES: ModelStory[] = [
  { key: "sb-dunk", name: "Nike SB Dunk", match: /\b(sb dunk|dunk sb)\b/i, since: "2002", fact: "Nike SB arrancó en 2002 de la mano de Sandy Bodecker: tomó el Dunk de baloncesto y lo llevó al skate." },
  { key: "dunk", name: "Nike Dunk", match: /\bdunk\b/i, since: "1985", designer: "Peter Moore", fact: "Nació para el baloncesto universitario de Estados Unidos: cada equipo tenía el suyo con sus colores." },
  { key: "jordan-1", name: "Air Jordan 1", match: /\bjordan 1\b/i, since: "1985", designer: "Peter Moore", fact: "El primer tenis con el nombre de Michael Jordan. Llegó a las tiendas en abril de 1985." },
  { key: "jordan-3", name: "Air Jordan 3", match: /\bjordan 3\b/i, since: "1988", designer: "Tinker Hatfield", fact: "El primer Jordan de Tinker Hatfield: estrenó el logo Jumpman y la cámara de aire a la vista." },
  { key: "jordan-4", name: "Air Jordan 4", match: /\bjordan 4\b/i, since: "1989", designer: "Tinker Hatfield", fact: "Fue el primer Jordan que se vendió en todo el mundo." },
  { key: "jordan-5", name: "Air Jordan 5", match: /\bjordan 5\b/i, since: "1990", designer: "Tinker Hatfield", fact: "Los “dientes de tiburón” de la suela vienen de un avión de combate P-51 Mustang." },
  { key: "jordan-6", name: "Air Jordan 6", match: /\bjordan 6\b/i, since: "1991", designer: "Tinker Hatfield", fact: "Con este modelo Michael Jordan ganó su primer campeonato de la NBA." },
  { key: "jordan-11", name: "Air Jordan 11", match: /\bjordan 11\b/i, since: "1995", designer: "Tinker Hatfield", fact: "Llevó el charol a una cancha de baloncesto." },
  { key: "jordan-12", name: "Air Jordan 12", match: /\bjordan 12\b/i, since: "1996", designer: "Tinker Hatfield", fact: "Sus costuras en forma de rayos vienen de la bandera japonesa del sol naciente. Fue el primer Jordan con Zoom Air." },
  { key: "jordan-2", name: "Air Jordan 2", match: /\bjordan 2\b/i, since: "1986", designer: "Bruce Kilgore y Peter Moore", fact: "Se fabricó en Italia y fue el primer Air Jordan sin el Swoosh de Nike." },
  { key: "spizike", name: "Jordan Spizike", match: /\bspizike\b/i, since: "2006", fact: "Rinde homenaje al cineasta Spike Lee y mezcla partes de varios Air Jordan, entre ellos el 3, el 4, el 5 y el 6." },
  { key: "jumpman-jack", name: "Jordan Jumpman Jack", match: /\bjumpman\b/i, since: "2024", fact: "Es el primer tenis propio de Travis Scott con Jordan. Salió en 2024." },
  { key: "air-force-1", name: "Nike Air Force 1", match: /\bair force (1|one)\b|\baf1\b/i, since: "1982", designer: "Bruce Kilgore", fact: "Fue el primer tenis de baloncesto con cámara de aire Nike Air." },
  { key: "air-max-95", name: "Nike Air Max 95", match: /\bair max 95\b/i, since: "1995", designer: "Sergio Lozano", fact: "Su diseño se inspira en el cuerpo humano: la suela es la columna y las capas, los músculos." },
  { key: "air-max-90", name: "Nike Air Max 90", match: /\bair max 90\b/i, since: "1990", designer: "Tinker Hatfield", fact: "Al principio se llamaba Air Max III; tomó el nombre de su año de salida cuando lo reeditaron en el 2000." },
  { key: "air-max-97", name: "Nike Air Max 97", match: /\bair max 97\b/i, since: "1997", designer: "Christian Tresser", fact: "Fue el primero con la cámara de aire a la vista a todo lo largo. Sus líneas salen de las ondas de una gota en el agua." },
  { key: "air-max-plus", name: "Nike Air Max Plus", match: /\bair max plus\b/i, since: "1998", designer: "Sean McDowell", fact: "Estrenó la amortiguación Tuned Air (de ahí “TN”). Sus líneas salen de las palmeras que el diseñador vio en Florida." },
  { key: "air-max-1000", name: "Nike Air Max 1000", match: /\bair max 1000\b/i, since: "2024", fact: "Es un Air Max 1 impreso en 3D casi por completo, hecho con la firma alemana Zellerfeld." },
  { key: "air-max-ecstasy", name: "Nike Air Max 2001 “Air Ecstasy”", match: /\bair max ecstasy\b/i, since: "2001", fact: "Salió en 2001 como tenis de correr del Alpha Project de Nike. Supreme lo trajo de vuelta en 2026." },
  { key: "air-max-dn8", name: "Nike Air Max Dn8", match: /\bdn8\b/i, since: "2025", fact: "Es el primero que lleva el Dynamic Air a todo el largo del pie, con dos cámaras de aire y ocho tubos." },
  { key: "vapormax", name: "Nike Air VaporMax", match: /\bvapormax\b/i, since: "2017", fact: "Fue el primer Nike Air sin espuma entre el pie y la cámara de aire: se pisa directamente sobre el aire." },
  { key: "air-max-1", name: "Nike Air Max 1", match: /\bair max 1(?!\d)/i, since: "1987", designer: "Tinker Hatfield", fact: "El primero con la cámara de aire a la vista; la idea salió del Centro Pompidou de París." },
  { key: "samba", name: "Adidas Samba", match: /\bsamba\b/i, since: "1949", designer: "Adi Dassler", fact: "Nació para jugar fútbol en canchas congeladas." },
  { key: "gazelle", name: "Adidas Gazelle", match: /\bgazelle\b/i, since: "1966", fact: "Nació como tenis de entrenamiento." },
  { key: "campus", name: "Adidas Campus", match: /\bcampus\b/i, since: "Años 70", fact: "Empezó a comienzos de los 70 como “Tournament”, un tenis de baloncesto; hacia 1980 pasó a llamarse Campus." },
  { key: "forum", name: "Adidas Forum", match: /\bforum\b/i, since: "1984", designer: "Jacques Chassaing", fact: "Tenis de baloncesto con correa cruzada en el tobillo. Michael Jordan lo usó en las pruebas olímpicas de 1984." },
  { key: "superstar", name: "Adidas Superstar", match: /\bsuperstar\b/i, fact: "Nació como versión baja de la Pro Model: fue el primer tenis bajo de baloncesto hecho todo en cuero." },
  { key: "stan-smith", name: "Adidas Stan Smith", match: /\bstan smith\b/i, since: "Años 60", fact: "Salió con el nombre del tenista francés Robert Haillet; en los años 70 pasó a llevar el de Stan Smith." },
  { key: "sl-72", name: "Adidas SL 72", match: /\bsl ?72\b/i, since: "1972", fact: "SL significa “Super Light”: salió como tenis de correr liviano para los Olímpicos de Múnich 1972." },
  { key: "handball-spezial", name: "Adidas Handball Spezial", match: /\bhand(ball)? spezial\b/i, since: "1979", fact: "Se diseñó como zapato de balonmano para canchas cubiertas y después pasó a usarse en la calle." },
  // Pares de Bad Bunny que no llevan el nombre de la silueta: cada uno con la suya.
  { key: "badbo", name: "Adidas BadBo 1.0", match: /\bbadbo\b/i, since: "2026", fact: "Es el primer tenis propio de Bad Bunny con Adidas. El blanco se estrenó en su show de medio tiempo del Super Bowl LX." },
  { key: "ballerina", name: "Adidas x Bad Bunny Ballerina", match: /\bballerina\b/i, since: "2025", fact: "Parte del Adidas Taekwondo, un zapato de artes marciales, mezclado con una zapatilla de ballet." },
  { key: "gazelle", name: "Adidas Gazelle Indoor “Cabo Rojo”", match: /\bcabo rojo\b/i, since: "2025", fact: "Hecho sobre la Gazelle Indoor. Es parte de la serie de Gazelle que Bad Bunny dedicó a lugares de Puerto Rico." },
  { key: "gazelle", name: "Adidas Gazelle “San Juan”", match: /bad bunny.*\bsan juan\b/i, since: "2024", fact: "Hecho sobre la Gazelle. Salió el 23 de junio de 2024, por la Noche de San Juan." },
  { key: "gazelle", name: "Adidas Gazelle Indoor x Messi", match: /bad bunny.*\bmessi\b/i, since: "2024", fact: "Hecho sobre la Gazelle Indoor. Bad Bunny y Lionel Messi lo sacaron juntos en octubre de 2024." },
  { key: "campus", name: "Adidas Campus “Chalky Brown”", match: /\bchalky brown\b/i, since: "2023", fact: "Hecho sobre la Campus. Salió en julio de 2023." },
  { key: "forum", name: "Adidas Forum Buckle Low “Easter Egg”", match: /\beaster egg\b/i, since: "2021", fact: "Fue el segundo par de Bad Bunny con Adidas. Salió el domingo de Pascua de 2021." },
  { key: "response-cl", name: "Adidas Response CL “Paso Fino”", match: /\bpaso fino\b/i, since: "2023", fact: "Hecho sobre el Response CL, un tenis de correr de Adidas. Salió en octubre de 2023." },
  { key: "response-cl", name: "Adidas x Bad Bunny Response CL", match: /bad bunny.*\bresponse\b|\bresponse\b.*bad bunny/i, since: "2022", fact: "Los primeros Response CL de Bad Bunny salieron en marzo de 2022, en amarillo y en crema." },
  { key: "adifom-q", name: "Adidas Adifom Q", match: /\badifo(a)?m q\b/i, since: "2022", fact: "Está hecho de espuma moldeada y toma su forma del Adidas Quake, un tenis de correr de 2001." },
  { key: "adistar-xlg", name: "Adidas Adistar XLG", match: /\badistar xlg\b/i, fact: "Retoma el estilo de los tenis de correr Adistar de comienzos de los años 2000." },
  { key: "nmd-hu", name: "Adidas NMD Hu", match: /\bnmd hu\b/i, since: "2016", designer: "Pharrell Williams", fact: "El primer par, amarillo, llevaba bordado “HUMAN” en un pie y “RACE” en el otro." },
  { key: "sobakov", name: "Adidas Sobakov", match: /\bsobakov\b/i, since: "2018", fact: "Tenis inspirado en el fútbol: sus franjas onduladas vienen del guayo Adidas Predator." },
  { key: "i-5923", name: "Adidas I-5923", match: /\bi-5923\b/i, since: "2017", fact: "Antes se llamaba Iniki Runner; en noviembre de 2017 Adidas lo rebautizó I-5923 por una referencia de su archivo." },
  { key: "yeezy-350", name: "Yeezy Boost 350", match: /\byeezy (boost )?350\b/i, since: "2015", fact: "El primer color, Turtle Dove, salió en junio de 2015." },
  { key: "yeezy-700", name: "Yeezy 700", match: /\byeezy (boost )?700\b|\b700 analog\b/i, since: "2017", fact: "Debutó en 2017 con el color Wave Runner." },
  { key: "yeezy-500", name: "Yeezy 500", match: /\byeezy 500\b/i, since: "2018", fact: "Llegó en 2018; su primer color fue el Blush." },
  { key: "yeezy-slide", name: "Yeezy Slide", match: /\byeezy slide\b/i, since: "2019", fact: "Salió en diciembre de 2019." },
  { key: "yeezy-450", name: "Yeezy 450", match: /\byeezy 450\b/i, since: "2021", designer: "Steven Smith", fact: "Antes de salir se le conocía como Yeezy 451. Su primer color fue el Cloud White." },
  { key: "yeezy-380", name: "Yeezy Boost 380", match: /\byeezy (boost )?380\b/i, since: "2019", fact: "Durante meses se habló de él como Yeezy 350 V3 y terminó llamándose 380. Debutó en color Alien." },
  { key: "yeezy-quantum", name: "Yeezy Quantum", match: /\byeezy (quantum|qntm)\b/i, since: "2020", fact: "Debutó en Chicago durante el All-Star de la NBA de 2020, con una versión para cancha y otra de calle." },
  { key: "yeezy-knit", name: "Yeezy Knit Runner", match: /\bknit (rnr|runner)\b/i, since: "2021", fact: "El primero salió por sorpresa en septiembre de 2021, en color Sulfur." },
  { key: "yeezy-desert-boot", name: "Yeezy Desert Boot", match: /\byeezy desert boot\b/i, since: "2019", fact: "El color Rock salió en abril de 2019. La silueta viene de la bota Desert Rat de Yeezy Season 6." },
  { key: "ys-01", name: "YZY YS-01", match: /\bys-?01\b/i, since: "2025", fact: "Es la chancla que Ye vende con su propia marca desde agosto de 2025, ya sin Adidas. Viene de la Yeezy Slide de 2019." },
  { key: "yeezy-foam", name: "Yeezy Foam Runner", match: /\bfoam (rnr|runner)\b/i, since: "2020", fact: "Salió en junio de 2020 con el color Ararat." },
  { key: "nb-550", name: "New Balance 550", match: /new balance.*\b550\b/i, since: "1989", designer: "Steven Smith", fact: "Nació como tenis de baloncesto y casi se olvida; volvió en 2020 de la mano de Aimé Leon Dore." },
  { key: "nb-990", name: "New Balance 990", match: /\b990(v\d)?\b/i, since: "1982", fact: "Fue el primer tenis de correr que costó 100 dólares." },
  { key: "nb-993", name: "New Balance 993", match: /\b993\b/i, since: "2008", fact: "Combinó lo mejor del 991 y del 992 en un solo diseño, fabricado en Estados Unidos." },
  { key: "nb-1000", name: "New Balance 1000", match: /new balance.*\b1000\b/i, since: "1999", fact: "Salió en 1999 como tenis de correr, pasó casi inadvertido y New Balance lo trajo de vuelta en 2024." },
  { key: "nb-530", name: "New Balance 530", match: /new balance.*\b530\b/i, since: "1992", fact: "Nació en 1992 como tenis de correr, con amortiguación ABZORB en el talón." },
  { key: "nb-610", name: "New Balance 610", match: /new balance.*\b610\b/i, fact: "Nació como tenis para correr en montaña. New Balance lo trajo de vuelta en 2022." },
  { key: "nb-1906", name: "New Balance 1906", match: /\b1906r?\b/i, fact: "El nombre viene del año en que se fundó New Balance: 1906." },
  { key: "kayano-14", name: "Asics Gel-Kayano 14", match: /\bkayano 14\b/i, since: "2008", designer: "Hidenori Yamashita", fact: "Fue el primer Kayano que no diseñó Toshikazu Kayano, el creador de la línea." },
  { key: "kayano-12-1", name: "Asics Gel-Kayano 12.1", match: /\bkayano 12\.1\b/i, since: "2024", fact: "Une la parte de arriba del Gel-Kayano 12 de 2006 con la suela del Gel-Nimbus 17. Debutó con Kith en 2024." },
  { key: "kayano-20", name: "Asics Gel-Kayano 20", match: /\bkayano 20\b/i, since: "2013", fact: "Es la edición número 20 de la línea Kayano, que lleva el apellido de su creador, Toshikazu Kayano." },
  { key: "gt-2160", name: "Asics GT-2160", match: /\bgt-?2160\b/i, fact: "Tenis de correr de la serie GT-2000, de comienzos de los 2010. Asics lo recuperó en 2023." },
  { key: "gel-nyc", name: "Asics Gel-NYC", match: /\bgel.?nyc\b/i, since: "2023", fact: "Mezcla tres modelos del archivo de Asics: Gel-Nimbus 3 y Gel-MC Plus V arriba, y la suela del Gel-Cumulus 16." },
  { key: "gel-1130", name: "Asics Gel-1130", match: /\bgel.?1130\b/i, since: "2008", fact: "Fue el noveno modelo de la serie Gel-1000, la línea de entrada de Asics para correr. Volvió en 2021." },
  { key: "gel-ds-trainer", name: "Asics Gel-DS Trainer 14", match: /\bgel.?ds trainer\b/i, since: "2009", fact: "Salió en 2009 como tenis de correr de la serie DS. Asics lo trajo de vuelta en 2025." },
  { key: "gel-lyte-3", name: "Asics Gel-Lyte III", match: /\bgel.?lyte (3|iii)\b/i, since: "1990", designer: "Shigeyuki Mitsui" },
  { key: "acs-nexxt", name: "Salomon ACS Nexxt by Feid", match: /\bacs nexxt\b/i, since: "2026", fact: "“The Green Star” estrenó en 2026 el ACS Nexxt, un modelo que Feid hizo con Salomon a partir del ACS Pro." },
  { key: "xt-4", name: "Salomon x Feid XT-4", match: /\bferxxocalipsis\b/i, since: "2024", fact: "La alianza de Feid con Salomon empezó en 2024 con un XT-4 verde neón: al principio fueron solo 100 pares." },
  { key: "old-skool", name: "Vans Old Skool", match: /\bold skool\b/i, since: "1977", fact: "Salió como “Style 36” y fue el primer Vans con la raya lateral, que nació de un garabato de Paul Van Doren." },
  { key: "rowley", name: "Vans Rowley Classic", match: /\browley\b/i, since: "1999", fact: "Fue el primer tenis propio del skater Geoff Rowley con Vans." },
  { key: "echo-clog", name: "Crocs Echo Clog", match: /\becho clog\b/i, since: "2022", fact: "Salió en octubre de 2022, en los 20 años de Crocs, como versión de corte deportivo del Classic Clog." },
  { key: "classic-clog", name: "Crocs Classic Clog", match: /\bcrocs\b.*\bclog\b/i, since: "2002", fact: "Crocs se presentó en 2002 en la feria de botes de Fort Lauderdale: llevaron 200 pares y se vendieron todos." },
  { key: "stinson", name: "Hoka Stinson Evo", match: /\bstinson\b/i, since: "2012", fact: "El Stinson Evo original fue un tenis de montaña de 2012, de suela muy gruesa. Hoka lo trajo de vuelta en 2024." },
  { key: "bapesta", name: "Bape Sta", match: /\bbape ?sta\b/i, since: "2000", designer: "Nigo", fact: "Nigo tomó la forma del Nike Air Force 1 y cambió el logo por una estrella fugaz, la “STA”." },
  { key: "out-of-office", name: "Off-White Out Of Office", match: /\bout of office\b/i, since: "2020", designer: "Virgil Abloh", fact: "Virgil Abloh lo diseñó a partir de los tenis de tenis de finales de los 80 y comienzos de los 90." },
  { key: "ow-vulcanized", name: "Off-White Vulcanized", match: /off-white.*\bvulcanized\b/i, since: "2018", designer: "Virgil Abloh", fact: "Es la versión de Virgil Abloh del tenis de skate clásico de lona con suela vulcanizada." },
  { key: "skel-top", name: "Amiri Skel-Top", match: /\bskel.?top\b/i, since: "2020", designer: "Mike Amiri", fact: "Mike Amiri lo presentó en París en enero de 2020. Los apliques en forma de hueso le dan el nombre." },
  { key: "le-fleur", name: "Converse x Golf le Fleur", match: /\ble fleur\b/i, since: "2017", fact: "La línea de Tyler, the Creator con Converse empezó en 2017, sobre el Converse One Star." },
  { key: "timberland-premium", name: "Timberland Premium", match: /timberland.*\bpremium\b/i, since: "1973", fact: "Viene de la bota amarilla de Timberland, que nació en 1973 como bota impermeable de trabajo." },
  { key: "xt-6", name: "Salomon XT-6", match: /\bxt-?6\b/i, since: "2013", fact: "Nació para carreras de montaña de larga distancia, para atletas como Kilian Jornet." },
  // Modelos más recientes o menos comunes en el catálogo.
  { key: "mind-001", name: "Nike Mind 001", match: /\bmind 001\b/i, since: "2026", fact: "De la primera línea de Nike basada en neurociencia: 22 nodos de espuma en la suela estimulan los receptores del pie." },
  { key: "mind-002", name: "Nike Mind 002", match: /\bmind 002\b/i, since: "2026", fact: "De la primera línea de Nike basada en neurociencia: 22 nodos de espuma en la suela estimulan los receptores del pie." },
  { key: "jellyfish", name: "Adidas Adistar Jellyfish", match: /\bjellyfish\b/i, since: "2025", designer: "Pharrell Williams", fact: "Su diseño se inspira en las medusas y parte del Adistar Cushion, un tenis de correr de Adidas." },
  { key: "vomero", name: "Nike Vomero Plus", match: /\bvomero plus\b/i, since: "2025", fact: "Salió en agosto de 2025 con toda la mediasuela en espuma ZoomX, más blanda y liviana que la del Vomero 18." },
  { key: "vomero", name: "Nike Vomero", match: /\bvomero\b/i, since: "2006", fact: "La línea nació en 2006 como tenis para correr muy acolchado, con Zoom Air a todo lo largo." },
  { key: "kobe", name: "Nike Kobe 6", match: /\bkobe\b.*\bgrinch\b/i, since: "2010", designer: "Eric Avar", fact: "Kobe estrenó el color Grinch el 25 de diciembre de 2010, en el juego de Navidad contra Miami." },
  { key: "kobe", name: "Nike Kobe", match: /\bkobe\b/i, since: "2005", fact: "Kobe Bryant estrenó su primer tenis con Nike, el Zoom Kobe 1, en el juego de Navidad de 2005." },
  { key: "cortez", name: "Nike Cortez", match: /\bcortez\b/i, since: "1972", designer: "Bill Bowerman", fact: "Nació como tenis para correr largas distancias. Lo diseñó Bill Bowerman, uno de los fundadores de Nike." },
  { key: "blazer", name: "Nike Blazer", match: /\bblazer\b/i, since: "Años 70", fact: "Nació como tenis de baloncesto y lleva el nombre de los Portland Trail Blazers, el equipo de la NBA vecino de Nike." },
  { key: "total-90", name: "Nike Total 90 III", match: /\btotal 90\b/i, since: "2004", fact: "Nació en 2004 como guayo de fútbol; en 2025 volvió convertido en tenis de calle." },
  { key: "mac-attack", name: "Nike Mac Attack", match: /\bmac attack\b/i, since: "1984", fact: "Fue el tenis de John McEnroe en 1984 y no se volvió a fabricar hasta 2023." },
  { key: "field-jaxx", name: "Nike Zoom Field Jaxx", match: /\bfield jaxx\b/i, since: "2024", fact: "El modelo de Travis Scott que mezcla el tenis de correr Zoom Spiridon con el guayo de béisbol Land Shark." },
  { key: "big-nike", name: "Nike Big Nike", match: /\bbig nike\b/i, since: "Años 80", fact: "Tenis de baloncesto de los 80, de la misma época del Dunk. La versión baja volvió en 2024." },
  { key: "p-6000", name: "Nike P-6000", match: /\bp-?6000\b/i, since: "2019", fact: "Salió en 2019 y toma rasgos de los tenis de correr Pegasus de los años 2000." },
  { key: "gato", name: "Nike Gato", match: /\bnike gato\b/i, since: "2010", fact: "Nació en 2010 como tenis de fútbol sala; después Nike SB lo adaptó al skate." },
  { key: "sabrina-3", name: "Nike Sabrina 3", match: /\bsabrina 3\b/i, since: "2025", fact: "Es el tercer tenis propio de la basquetbolista Sabrina Ionescu." },
  // Al final: la historia de la colaboración o de la marca, para pares que no caen en ninguna silueta de arriba.
  { key: "bad-bunny", name: "Adidas x Bad Bunny", match: /adidas x bad bunny/i, since: "2021", fact: "La colaboración empezó en 2021 con el Forum Buckle Low “The First Café”, por el primer café de la mañana del artista." },
  { key: "onitsuka", name: "Onitsuka Tiger", match: /onitsuka tiger/i, since: "1949", fact: "Kihachiro Onitsuka fundó la marca en Kobe, Japón. En 1977 dio origen a Asics." },
];

/** La silueta de un par, por su marca y nombre; undefined si no se reconoce. */
export function modelStoryOf(p: { brand: string; name: string; category?: string }): ModelStory | undefined {
  if (p.category && p.category !== "sneakers") return undefined;
  const text = `${p.brand} ${p.name}`;
  return MODEL_STORIES.find((m) => m.match.test(text));
}

/** Código de estilo del fabricante, si viene en la descripción del par ("Código de estilo DH9765-100"). */
export function styleCodeOf(descriptions: string[]): string | undefined {
  for (const d of descriptions) {
    const m = /c[oó]digo de estilo:?\s+([A-Z0-9][A-Z0-9 -]{3,14}[A-Z0-9])/i.exec(d);
    if (m) return m[1].trim().toUpperCase();
  }
  return undefined;
}
