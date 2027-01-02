export type LegalSection = {
  title: string;
  paragraphs: string[];
  listItems?: string[];
};

export type LegalPageContent = {
  slug: "cgu" | "privacy" | "mentions";
  title: string;
  updatedAt: string;
  sections: LegalSection[];
};

/** Read by a person: the law gives one month to answer a request about personal data. */
const CONTACT_EMAIL = "contact@allaboard.fr";

/**
 * Who publishes the site. NOT DECIDED YET (2027-01-02): replace both texts before
 * production.
 *
 * - An association or a company: exact name and legal form, address of the head
 *   office, phone, RNA or SIREN number (and capital of a company), publication director.
 * - A person without a professional activity: their name. No address, no phone.
 */
const PUBLISHER = {
  fr: "L’identité de l’éditeur et le nom du directeur de la publication seront indiqués ici avant l’ouverture du site au public.",
  en: "The identity of the publisher and the name of the publication director will be given here before the site opens to the public.",
};

export const legacyLegalCguFr: LegalPageContent = {
  slug: "cgu",
  title: "Conditions Générales d’Utilisation",
  updatedAt: "2 janvier 2027",
  sections: [
    {
      title: "1. Présentation du service",
      paragraphs: [
        "AllAboard est une plateforme d’entraide étudiante permettant aux utilisateurs de publier des requêtes d’aide, de répondre à celles d’autres étudiants, et de communiquer en temps réel. Le service est accessible à toute personne disposant d’un compte valide.",
      ],
    },
    {
      title: "2. Acceptation des CGU",
      paragraphs: [
        "L’utilisation de AllAboard implique l’acceptation pleine et entière des présentes Conditions Générales d’Utilisation. Tout utilisateur qui s’inscrit sur la plateforme s’engage à les respecter.",
      ],
    },
    {
      title: "3. Inscription et compte utilisateur",
      paragraphs: [
        "AllAboard est ouvert aux personnes de 15 ans et plus.",
        "Pour accéder à toutes les fonctionnalités, l’utilisateur crée un compte avec son nom et une passkey, ou avec Google lorsque ce choix est proposé. Avec une passkey, l’adresse e-mail est facultative.",
        "Toute utilisation du compte est sous la responsabilité exclusive de l’utilisateur.",
      ],
    },
    {
      title: "4. Règles de conduite",
      paragraphs: ["Les utilisateurs s’engagent à :"],
      listItems: [
        "Adopter un comportement respectueux envers les autres membres",
        "Ne pas publier de contenu offensant, diffamatoire, haineux ou illégal",
        "Ne pas usurper l’identité d’une autre personne",
        "Respecter les droits de propriété intellectuelle des autres utilisateurs",
      ],
    },
    {
      title: "5. Contenu publié",
      paragraphs: [
        "L’utilisateur est seul responsable des contenus qu’il publie sur AllAboard (posts, commentaires, messages).",
        "AllAboard se réserve le droit de supprimer tout contenu ne respectant pas ces CGU, sans préavis.",
      ],
    },
    {
      title: "6. Données personnelles",
      paragraphs: [
        "AllAboard collecte et traite des données personnelles conformément à sa Politique de confidentialité.",
      ],
    },
    {
      title: "7. Suspension et suppression de compte",
      paragraphs: [
        "AllAboard se réserve le droit de suspendre ou supprimer le compte d’un utilisateur en cas de violation des présentes CGU.",
      ],
    },
    {
      title: "8. Limitation de responsabilité",
      paragraphs: [
        "AllAboard est une plateforme d’entraide entre étudiants. Les réponses publiées par les utilisateurs n’engagent pas la responsabilité de AllAboard.",
      ],
    },
    {
      title: "9. Modification des CGU",
      paragraphs: [
        "AllAboard se réserve le droit de modifier les présentes CGU à tout moment.",
      ],
    },
    {
      title: "10. Droit applicable",
      paragraphs: [
        "Les présentes CGU sont soumises au droit français.",
      ],
    },
  ],
};

export const legacyLegalPrivacyFr: LegalPageContent = {
  slug: "privacy",
  title: "Politique de confidentialité",
  updatedAt: "2 janvier 2027",
  sections: [
    {
      title: "1. Responsable du traitement",
      paragraphs: [
        "L’éditeur du site, nommé dans les mentions légales, est responsable de vos données personnelles sur AllAboard.",
        `Pour toute question ou demande sur vos données, écrivez à ${CONTACT_EMAIL}.`,
      ],
    },
    {
      title: "2. Données collectées",
      paragraphs: [
        "Pour vous inscrire avec une passkey, seul votre nom est obligatoire. Nous collectons les données suivantes :",
      ],
      listItems: [
        "Identification : votre nom et, si vous la donnez, votre adresse e-mail. Cette adresse n’apparaît pas sur votre profil : vous et les administrateurs êtes seuls à la voir. Si votre compte n’a pas de nom, le début de l’adresse en tient lieu",
        "Connexion : la clé publique de vos passkeys, le type d’appareil et la date de leur dernière utilisation. Votre empreinte, votre visage et votre code restent sur votre appareil. Si vous vous connectez avec Google, nous recevons votre identifiant Google, votre nom, votre adresse et votre photo",
        "Profil : photo, accroche, niveau d’études et présentation",
        "Contenus publiés : demandes d’aide, réponses, ressources, projets, missions, candidatures, votes, +1 et commentaires, « j’aime » et favoris",
        "Messages : les textes, images, messages vocaux, vidéos et enregistrements d’écran que vous envoyez, et leurs annotations. Ils ne sont pas chiffrés de bout en bout",
        "Votre équipage : les membres avec qui vous êtes en lien, les demandes envoyées et reçues, et les personnes que vous avez bloquées. Vous seul voyez votre équipage, sauf si vous choisissez de le montrer aux membres qui en font partie. Le mot joint à une demande est effacé si elle est annulée ou reste 30 jours sans réponse ; si elle est acceptée, il devient un message de votre conversation. S’il est signalé, l’équipe de modération en garde une copie",
        "Recherche de membres : si vous y apparaissez, les membres connectés vous trouvent par votre nom, ou par une compétence que votre profil montre déjà comme reconnue (un +1, un projet ou une mission validée), et voient votre photo, votre accroche et ce que vous avez en commun. Un nouveau compte y apparaît, comme l’indique le formulaire d’inscription ; un compte plus ancien n’y apparaît que si vous l’acceptez. Votre adresse e-mail ne sert jamais à la recherche. Vous en sortez quand vous voulez depuis votre profil, et votre équipage vous trouve toujours. Aucun historique des recherches n’est gardé sur votre compte",
        "Alertes de missions, si vous en activez : les compétences choisies et la date de votre dernière visite de la liste des missions. Elles restent privées : l’auteur d’une mission voit seulement combien de membres ont une alerte sur ses compétences, et rien en dessous de 5. Vous les désactivez depuis votre profil",
        "Compte GitHub, si vous le connectez : identifiant et pseudo, pour vérifier les dépôts de vos projets. Ils sont effacés dès que vous le déconnectez depuis votre profil",
        "Notifications, si vous les activez : l’adresse technique que votre navigateur fournit pour les recevoir, et le nom de ce navigateur. Elles sont effacées quand vous les désactivez",
        "Signalements : le motif, vos précisions et, pour un message, une copie de ce message",
        "Adresse IP : AllAboard ne l’enregistre pas. Nos hébergeurs la traitent pour acheminer les pages et protéger le site",
      ],
    },
    {
      title: "3. Finalités du traitement",
      paragraphs: [
        "Vos données sont utilisées pour fournir le service, personnaliser votre expérience et assurer la modération. Nous ne les vendons pas, et le site n’affiche pas de publicité.",
        "Quand vous candidatez à une mission, son auteur voit à côté de votre message un résumé de votre profil public : les +1 reçus sur les compétences demandées, vos missions validées et vos projets. Vous voyez le même résumé avant d’envoyer. Il ne contient ni note ni classement : c’est l’auteur qui choisit.",
        "Quand vous proposez des missions, vos missions et votre profil montrent à tous des faits calculés à partir de votre activité : le nombre de missions terminées, le nombre de personnes validées, sans leur nom, et votre délai de réponse habituel aux candidatures des 12 derniers mois. Ce délai ne s’affiche que si vous répondez à la plupart des candidatures ; sinon, vous êtes seul à en connaître la raison.",
        "Quand vous avez participé à une mission, son auteur peut vous inviter à une autre de ses missions. Seuls lui, vous et l’équipe de modération voient cette invitation et votre réponse. Bloquer cette personne annule ses invitations en attente.",
      ],
    },
    {
      title: "4. Bases légales",
      paragraphs: [
        "Nous traitons vos données sur ces bases :",
      ],
      listItems: [
        "Le contrat entre vous et nous, c’est-à-dire les CGU : votre compte, vos publications, vos messages, vos missions et vos projets",
        "Notre intérêt légitime : modérer les contenus, protéger le site contre les abus et aider les membres à se trouver",
        "Votre consentement : les notifications, l’aide par IA et la connexion de votre compte GitHub. Vous pouvez le retirer à tout moment",
      ],
    },
    {
      title: "5. Aide par IA pour présenter un projet",
      paragraphs: [
        "Dans le formulaire d’un projet, vous pouvez demander une proposition de résumé et de compétences. Rien n’est envoyé tant que vous ne cliquez pas sur le bouton.",
        "Le texte de votre description est alors envoyé à Anthropic, l’entreprise qui fournit l’IA Claude, avec la langue du site et la liste des compétences. Nous n’ajoutons ni votre nom, ni votre e-mail, ni votre identifiant, mais votre texte peut en contenir : relisez-le avant de l’envoyer.",
        "Ce texte est stocké aux États-Unis et peut être traité dans d’autres pays.",
        "AllAboard ne garde pas ce texte tant que vous n’enregistrez pas le projet. Anthropic l’efface en principe sous 30 jours, ou plus tard s’il est signalé comme contraire à ses règles, et ne l’utilise pas pour entraîner ses modèles sans notre accord.",
      ],
    },
    {
      title: "6. Qui voit vos données",
      paragraphs: [
        "Votre profil, vos demandes d’aide, vos réponses, vos ressources, vos projets et vos missions sont visibles sans compte. Votre profil, vos demandes et vos ressources peuvent apparaître dans un moteur de recherche.",
        "Seules les personnes d’une conversation voient ses messages. L’équipe de modération ne voit dans l’application que les messages signalés.",
        "Un filtre de mots peut retenir une publication. Une personne de l’équipe décide ensuite : aucun programme ne décide seul.",
        "Ces entreprises traitent aussi des données, chacune pour ce qui la concerne :",
      ],
      listItems: [
        "Hetzner Online GmbH (Allemagne) : hébergement du site et de la base de données",
        "Cloudflare, Inc. (États-Unis) : acheminement et protection du trafic, et stockage dans l’Union européenne des photos, vidéos et messages vocaux",
        `IONOS : réception des e-mails envoyés à ${CONTACT_EMAIL}`,
        "Google, Apple, Mozilla ou Microsoft, selon votre navigateur : transport des notifications, dont ils ne peuvent pas lire le contenu",
        "Google et GitHub, si vous reliez un compte chez eux",
        "Anthropic (États-Unis), si vous demandez l’aide par IA",
      ],
    },
    {
      title: "7. Transferts hors de l’Union européenne",
      paragraphs: [
        "Cloudflare et Anthropic peuvent traiter des données aux États-Unis ou dans d’autres pays. Ces transferts s’appuient sur les clauses contractuelles types de la Commission européenne.",
        "Google, Apple, Mozilla, Microsoft et GitHub appliquent leurs propres règles aux services que vous choisissez d’utiliser chez eux.",
      ],
    },
    {
      title: "8. Publication sur Intuition",
      paragraphs: [
        "Les +1, les votes et les missions validées peuvent être publiés sur Intuition, un registre public (une blockchain), aujourd’hui sur un réseau de test.",
        "On peut y lire l’adresse de votre profil, la compétence, le projet, la ressource ou la mission concernés, et l’adresse du profil de la personne qui donne le +1, ou du compte technique créé pour elle. Votre nom, votre e-mail et vos textes n’y figurent pas.",
        "Ce qui y est inscrit ne peut pas être effacé, même si vous retirez un +1 ou supprimez votre compte. L’adresse de votre profil ne montre alors plus aucune donnée.",
      ],
    },
    {
      title: "9. Durées de conservation",
      paragraphs: [
        "Nous gardons vos données pendant ces durées :",
      ],
      listItems: [
        "Votre compte et vos contenus : tant que vous utilisez AllAboard. Un compte sans connexion pendant 2 ans est supprimé",
        "Un message supprimé : son texte et ses fichiers sont effacés aussitôt",
        "Une demande d’aide supprimée : elle quitte le site aussitôt, et notre base au plus tard avec votre compte, ou avant si vous nous le demandez",
        "La copie d’un message signalé : au plus tard jusqu’à la suppression du compte de son auteur ou de la personne qui l’a signalé",
        "Les sauvegardes : 30 jours au plus. Une donnée supprimée peut y rester jusque-là",
      ],
    },
    {
      title: "10. Cookies et stockage dans votre navigateur",
      paragraphs: [
        "AllAboard n’utilise que ce qui est nécessaire au site. Il n’y a ni publicité ni mesure d’audience, et donc pas de bandeau à accepter.",
      ],
      listItems: [
        "Session (access_token) : vous garde connecté pendant 24 heures",
        "Langue (NEXT_LOCALE) : retient le français ou l’anglais jusqu’à la fermeture du navigateur",
        "Connexion avec Google (google_oauth) : protège le passage par Google, pendant 10 minutes",
        "Menu (allaboard.sidebar.expanded) : retient si vous l’avez laissé ouvert, jusqu’à ce que vous vidiez votre navigateur",
        "Clé de signature : si vous activez la signature de vos +1 sur un appareil, une clé valable 30 jours y est gardée, et effacée quand vous vous déconnectez",
      ],
    },
    {
      title: "11. Vos droits",
      paragraphs: [
        "Vous pouvez demander l’accès à vos données, leur correction, leur effacement, une copie dans un format réutilisable ou la limitation de leur usage, et vous opposer à un traitement. Votre profil vous permet déjà d’en corriger une grande partie.",
        `Écrivez à ${CONTACT_EMAIL} en donnant l’adresse de votre profil. Avant d’agir, nous vérifions que ce compte est bien le vôtre. Nous répondons sous un mois.`,
        "Si notre réponse ne vous convient pas, vous pouvez adresser une réclamation à la CNIL : https://www.cnil.fr/fr/plaintes",
      ],
    },
    {
      title: "12. Modifications de ce texte",
      paragraphs: [
        "La date en haut de la page indique la dernière modification.",
      ],
    },
  ],
};

export const legacyLegalMentionsFr: LegalPageContent = {
  slug: "mentions",
  title: "Mentions légales",
  updatedAt: "2 janvier 2027",
  sections: [
    {
      title: "1. Éditeur du site",
      paragraphs: [
        "AllAboard — plateforme d’entraide étudiante.",
        PUBLISHER.fr,
        `Contact : ${CONTACT_EMAIL}`,
      ],
    },
    {
      title: "2. Hébergement",
      paragraphs: [
        "Site et base de données : Hetzner Online GmbH, Industriestr. 25, 91710 Gunzenhausen, Allemagne. Téléphone : +49 9831 505-0.",
        "Fichiers et acheminement du trafic : Cloudflare, Inc., 101 Townsend Street, San Francisco, CA 94107, États-Unis. Téléphone : +1 650 319 8930.",
      ],
    },
    {
      title: "3. Signaler un contenu",
      paragraphs: [
        `Pour signaler un contenu illicite ou contraire aux CGU, utilisez le bouton « Signaler » d’un message ou d’un projet, ou écrivez à ${CONTACT_EMAIL} en donnant l’adresse de la page et la raison.`,
      ],
    },
  ],
};

export const legacyLegalCguEn: LegalPageContent = {
  slug: "cgu",
  title: "Terms of Use",
  updatedAt: "January 2, 2027",
  sections: [
    {
      title: "1. Service overview",
      paragraphs: [
        "AllAboard is a peer-help platform where students post help requests, reply to others and chat in real time.",
      ],
    },
    {
      title: "2. Acceptance of terms",
      paragraphs: [
        "Using AllAboard means you fully accept these Terms of Use. Registration implies compliance.",
      ],
    },
    {
      title: "3. Registration and account",
      paragraphs: [
        "AllAboard is open to people aged 15 and over.",
        "To use every feature, you create an account with your name and a passkey, or with Google where it is offered. With a passkey, the email address is optional.",
        "You are solely responsible for activity on your account.",
      ],
    },
    {
      title: "4. Code of conduct",
      paragraphs: ["Users agree to:"],
      listItems: [
        "Behave respectfully toward other members",
        "Not publish offensive, hateful or illegal content",
        "Not impersonate another person",
        "Respect intellectual property rights",
      ],
    },
    {
      title: "5. Published content",
      paragraphs: [
        "You are responsible for posts, comments and messages you publish.",
        "AllAboard may remove content that violates these terms without notice.",
      ],
    },
    {
      title: "6. Personal data",
      paragraphs: [
        "AllAboard processes personal data according to its Privacy Policy.",
      ],
    },
    {
      title: "7. Account suspension",
      paragraphs: [
        "AllAboard may suspend or delete accounts that violate these terms.",
      ],
    },
    {
      title: "8. Liability",
      paragraphs: [
        "User-generated answers do not bind AllAboard’s liability as a peer-help platform.",
      ],
    },
    {
      title: "9. Changes to terms",
      paragraphs: ["AllAboard may update these terms at any time."],
    },
    {
      title: "10. Applicable law",
      paragraphs: ["These terms are governed by French law."],
    },
  ],
};

export const legacyLegalPrivacyEn: LegalPageContent = {
  slug: "privacy",
  title: "Privacy Policy",
  updatedAt: "January 2, 2027",
  sections: [
    {
      title: "1. Data controller",
      paragraphs: [
        "The publisher of the site, named in the legal notice, is responsible for your personal data on AllAboard.",
        `For any question or request about your data, write to ${CONTACT_EMAIL}.`,
      ],
    },
    {
      title: "2. Data collected",
      paragraphs: [
        "To sign up with a passkey, only your name is required. We collect the following data:",
      ],
      listItems: [
        "Identification: your name and, if you give it, your email address. This address does not appear on your profile: only you and the administrators see it. If your account has no name, the start of the address takes its place",
        "Sign-in: the public key of your passkeys, the type of device and the date they were last used. Your fingerprint, your face and your code stay on your device. If you sign in with Google, we receive your Google id, your name, your address and your photo",
        "Profile: photo, headline, education level and bio",
        "Published content: help requests, replies, resources, projects, missions, applications, votes, +1s and comments, likes and bookmarks",
        "Messages: the texts, images, voice messages, videos and screen recordings you send, and their annotations. They are not end-to-end encrypted",
        "Your crew: the members you are connected with, the requests sent and received, and the people you blocked. Only you see your crew, unless you choose to show it to the members in it. The note of a request is erased if the request is cancelled or stays 30 days without an answer; if it is accepted, it becomes a message in your conversation. If it is reported, the moderation team keeps a copy",
        "Member search: if you appear in it, signed-in members find you by name, or by a skill your profile already shows as vouched for (a +1, a project or a validated mission), and see your photo, your headline and what you have in common. A new account appears, as the sign-up form says; an older one appears only if you agree. Your email address is never used for the search. You leave it whenever you want from your profile, and your crew always finds you. No history of searches is kept on your account",
        "Mission alerts, if you turn some on: the skills you picked and the date of your last visit to the list of missions. They stay private: the author of a mission only sees how many members have an alert on its skills, and nothing below 5. You turn them off from your profile",
        "GitHub account, if you connect it: id and user name, to verify the repositories of your projects. Deleted as soon as you disconnect it from your profile",
        "Notifications, if you turn them on: the technical address your browser gives to receive them, and the name of this browser. Deleted when you turn them off",
        "Reports: the reason, your details and, for a message, a copy of this message",
        "IP address: AllAboard does not record it. Our hosts process it to deliver the pages and protect the site",
      ],
    },
    {
      title: "3. Processing purposes",
      paragraphs: [
        "Your data is used to provide the service, personalize your experience and ensure moderation. We do not sell it, and the site shows no advertising.",
        "When you apply to a mission, its author sees a summary of your public profile next to your message: the +1s you received on the wanted skills, your validated missions and your projects. You see the same summary before you send. It holds no score and no ranking: the author chooses.",
        "When you post missions, your missions and your profile show everyone facts computed from your activity: the number of missions completed, the number of people validated, without their names, and your usual answer time to the applications of the last 12 months. This answer time only shows if you answer most applications; otherwise, only you know why.",
        "When you took part in a mission, its author can invite you to another of their missions. Only they, you and the moderation team see this invitation and your answer. Blocking this person cancels their pending invitations.",
      ],
    },
    {
      title: "4. Legal bases",
      paragraphs: [
        "We process your data on these bases:",
      ],
      listItems: [
        "The contract between you and us, which is the Terms of Use: your account, your posts, your messages, your missions and your projects",
        "Our legitimate interest: moderating content, protecting the site against abuse and helping members find each other",
        "Your consent: notifications, the AI help and the connection of your GitHub account. You can withdraw it at any time",
      ],
    },
    {
      title: "5. AI help to present a project",
      paragraphs: [
        "In the form of a project, you can ask for a suggested summary and skills. Nothing is sent until you click the button.",
        "The text of your description is then sent to Anthropic, the company that provides the AI Claude, with the language of the site and the list of skills. We do not add your name, email or id, but your text may hold some: read it before you send it.",
        "This text is stored in the United States and may be processed in other countries.",
        "AllAboard does not keep this text until you save the project. Anthropic normally deletes it within 30 days, or later if it is flagged as breaking its rules, and does not use it to train its models without our permission.",
      ],
    },
    {
      title: "6. Who sees your data",
      paragraphs: [
        "Your profile, help requests, replies, resources, projects and missions are visible without an account. Your profile, your requests and your resources may appear in a search engine.",
        "Only the people in a conversation see its messages. In the app, the moderation team only sees the messages that were reported.",
        "A word filter may hold back a post. A person from the team then decides: no program decides alone.",
        "These companies also process data, each for its own part:",
      ],
      listItems: [
        "Hetzner Online GmbH (Germany): hosting of the site and of the database",
        "Cloudflare, Inc. (United States): delivery and protection of the traffic, and storage in the European Union of photos, videos and voice messages",
        `IONOS: reception of the emails sent to ${CONTACT_EMAIL}`,
        "Google, Apple, Mozilla or Microsoft, depending on your browser: transport of the notifications, whose content they cannot read",
        "Google and GitHub, if you link an account with them",
        "Anthropic (United States), if you ask for the AI help",
      ],
    },
    {
      title: "7. Transfers outside the European Union",
      paragraphs: [
        "Cloudflare and Anthropic may process data in the United States or in other countries. These transfers rely on the standard contractual clauses of the European Commission.",
        "Google, Apple, Mozilla, Microsoft and GitHub apply their own rules to the services you choose to use with them.",
      ],
    },
    {
      title: "8. Publication on Intuition",
      paragraphs: [
        "+1s, votes and validated missions may be published on Intuition, a public ledger (a blockchain), today on a test network.",
        "It can show the address of your profile, the skill, project, resource or mission concerned, and the address of the profile of the person who gives the +1, or of the technical account created for them. Your name, your email and your texts are not in it.",
        "What is written there cannot be erased, even if you withdraw a +1 or delete your account. The address of your profile then no longer shows any data.",
      ],
    },
    {
      title: "9. How long we keep data",
      paragraphs: [
        "We keep your data for these periods:",
      ],
      listItems: [
        "Your account and your content: as long as you use AllAboard. An account without a sign-in for 2 years is deleted",
        "A deleted message: its text and its files are erased at once",
        "A deleted help request: it leaves the site at once, and our database with your account at the latest, or earlier if you ask us",
        "The copy of a reported message: until the account of its author, or of the person who reported it, is deleted at the latest",
        "Backups: 30 days at most. Deleted data may stay in them until then",
      ],
    },
    {
      title: "10. Cookies and storage in your browser",
      paragraphs: [
        "AllAboard only uses what the site needs. There is no advertising and no audience measurement, so there is no banner to accept.",
      ],
      listItems: [
        "Session (access_token): keeps you signed in for 24 hours",
        "Language (NEXT_LOCALE): remembers French or English until you close the browser",
        "Sign-in with Google (google_oauth): protects the trip through Google, for 10 minutes",
        "Menu (allaboard.sidebar.expanded): remembers whether you left it open, until you clear your browser",
        "Signing key: if you turn on the signing of your +1s on a device, a key valid for 30 days is kept there, and erased when you sign out",
      ],
    },
    {
      title: "11. Your rights",
      paragraphs: [
        "You can ask for access to your data, its correction, its erasure, a copy in a reusable format or a limit on its use, and object to a processing. Your profile already lets you correct much of it.",
        `Write to ${CONTACT_EMAIL} and give the address of your profile. Before we act, we check that this account is yours. We answer within one month.`,
        "If our answer does not suit you, you can file a complaint with the CNIL, the French data protection authority: https://www.cnil.fr/en/plaintes",
      ],
    },
    {
      title: "12. Changes to this text",
      paragraphs: [
        "The date at the top of the page is that of the last change.",
      ],
    },
  ],
};

export const legacyLegalMentionsEn: LegalPageContent = {
  slug: "mentions",
  title: "Legal notice",
  updatedAt: "January 2, 2027",
  sections: [
    {
      title: "1. Site publisher",
      paragraphs: [
        "AllAboard — peer-help platform for students.",
        PUBLISHER.en,
        `Contact: ${CONTACT_EMAIL}`,
      ],
    },
    {
      title: "2. Hosting",
      paragraphs: [
        "Site and database: Hetzner Online GmbH, Industriestr. 25, 91710 Gunzenhausen, Germany. Phone: +49 9831 505-0.",
        "Files and traffic delivery: Cloudflare, Inc., 101 Townsend Street, San Francisco, CA 94107, United States. Phone: +1 650 319 8930.",
      ],
    },
    {
      title: "3. Reporting content",
      paragraphs: [
        `To report content that is illegal or against the Terms of Use, use the “Report” button of a message or a project, or write to ${CONTACT_EMAIL} with the address of the page and the reason.`,
      ],
    },
  ],
};

export function getLegalPageContent(
  slug: LegalPageContent["slug"],
  locale: "fr" | "en",
): LegalPageContent {
  const map = {
    fr: { cgu: legacyLegalCguFr, privacy: legacyLegalPrivacyFr, mentions: legacyLegalMentionsFr },
    en: { cgu: legacyLegalCguEn, privacy: legacyLegalPrivacyEn, mentions: legacyLegalMentionsEn },
  };
  return map[locale][slug];
}
