import { TOOL_STEP_MESSAGES } from '@ismou-workspace/artemis-contracts/client';
import type { Translation } from '@ismou-workspace/translations';
import type { ArtemisMessages } from './en';

const plural = (count: number, one: string, many: string) => (count <= 1 ? one : many);

export const fr: Translation<ArtemisMessages> = {
  layout: {
    appName: 'Artemis',
    navigation: 'Artemis',
    settings: 'Réglages',
    askArtemis: 'Demander à Artemis',
    backToArtemis: 'Revenir à Artemis',
  },
  chats: {
    section: 'Chats secondaires',
    new: 'Nouveau chat',
    none: 'Les chats que vous ouvrez à côté s’afficheront ici.',
    unread: 'Nouvelle réponse',
    running: 'Artemis répond',
  },
  assistant: {
    placeholder: 'Demandez ce que vous voulez à Artemis…',
    thinking: 'Réflexion…',
    followUp: 'Poursuivre',
    answer: 'La réponse d’Artemis',
  },
  conversations: {
    untitled: 'Nouvelle conversation',
    loadFailed: 'La conversation n’a pas pu être chargée',
    rename: {
      title: 'Renommer la conversation',
      name: 'Nom',
      invalidTitle: 'Le nom ne doit pas dépasser 200 caractères.',
      failed: 'La conversation n’a pas pu être renommée',
    },
    delete: {
      title: (title: string) => `Supprimer « ${title} » ?`,
      description: 'La conversation et ses fichiers seront définitivement supprimés.',
      failed: 'La conversation n’a pas pu être supprimée',
    },
  },
  chat: {
    placeholder: 'Demandez ce que vous voulez à Artemis',
    attach: 'Joindre',
    uploadFiles: 'Importer des fichiers',
    addEntities: (plural: string) => `Ajouter des ${plural}`,
    dropFiles: 'Déposez des fichiers pour les joindre',
    send: 'Envoyer',
    editMessage: 'Votre message',
    copy: 'Copier',
    copied: 'Copié',
    edit: 'Modifier',
    answerActions: 'Actions pour cette réponse',
    messageActions: 'Actions pour ce message',
    reaction: 'Réaction d’Artemis',
    copyFullAnswer: 'Copier la réponse entière',
    regenerate: 'Régénérer',
    seeSteps: 'Voir les étapes',
    seeRaw: 'Voir le message brut',
    rawTitle: 'Message brut',
    rawFailed: 'Le message brut n’a pas pu être chargé',
    attachmentUnsupported: (name: string) =>
      `Artemis ne peut pas lire « ${name} » : sans ordinateur, seuls les images, les PDF et les textes courts peuvent être joints.`,
    stepsTitle: 'Étapes',
    /** Mode développeur : les blocs compactés d’une conversation, entre les messages qu’ils couvrent. */
    compaction: {
      separator: (first: number, last: number) => `Tours ${first} à ${last} compactés`,
      actions: 'Actions pour ce bloc compacté',
      details: 'Détails',
      detailsTitle: 'Bloc compacté',
      id: 'Identifiant',
      turns: 'Tours',
      model: 'Modèle',
      tokens: 'Jetons',
      tokenCount: (input: number, output: number) => `${input} en entrée, ${output} en sortie`,
      createdAt: 'Créé le',
      keywords: 'Mots-clés',
      small: 'Résumé court',
      detailed: 'Résumé détaillé',
      ledger: 'Appels d’outils',
      noLedger: 'Aucun appel d’outil dans ces tours.',
    },
    /** Mode développeur : tous les blocs compactés de la conversation, depuis le détail du contexte. */
    compactions: {
      title: 'Compactages',
      none: 'Aucun compactage pour l’instant.',
      listLabel: 'Blocs compactés de cette conversation',
      viewLabel: 'Affichage',
      views: {
        compaction: 'Compactage',
        small: 'Simplifiée',
        detailed: 'Détaillée',
      },
    },
    /** Mode développeur : à quelle distance le prompt de la conversation est de son prochain compactage. */
    context: {
      label: 'Fenêtre de contexte',
      ringLabel: (percent: string) => `Contexte à ${percent} du seuil de compactage`,
      ofWindow: (percent: string, window: string) => `${percent} de la fenêtre de ${window}`,
      beforeCompaction: (trigger: string) => `sur ${trigger} avant le prochain compactage`,
      toGo: (tokens: string) => `encore ${tokens}`,
      compactsAtAnswerEnd: 'Compacté à la fin de cette réponse',
      waitingForTurns: 'Au-dessus du seuil, en attente d’autres tours complets pour compacter',
      segments: {
        turns: 'Tours récents',
        memory: 'Mémoire',
        overhead: 'Consigne système et outils',
      },
      turnCount: (count: number) => (count === 1 ? '1 tour' : `${count} tours`),
      spanCount: (count: number) => (count === 1 ? '1 bloc' : `${count} blocs`),
      rows: {
        compactions: 'Compactages',
        compactedTurns: 'Compactés',
        status: 'État',
      },
      status: {
        idle: 'Inactif',
        compacting: 'Compactage en cours',
        paused: 'En pause après des échecs',
      },
      none: 'Aucun pour l’instant',
      estimated: 'Estimé à partir du texte, comme le compactage le compte.',
      measured: (tokens: string) => `La dernière réponse a mesuré ${tokens} tokens`,
      showCompactions: 'Voir les compactages',
    },
    versions: 'Versions',
    version: (number: number) => `Version ${number}`,
    stopped: 'Réponse interrompue.',
    answerFailed: 'La réponse a échoué',
    sendFailed: 'Un problème est survenu',
    unknownError: 'Un problème est survenu.',
    attachmentTooLarge: (name: string, megabytes: number) => `${name} dépasse ${megabytes} Mo.`,
    attachmentFailed: (name: string, reason: string) => `${name} n’a pas pu être joint : ${reason}`,
    dictationFailed: 'Votre dictée n’a pas pu être transcrite',
    intro: {
      unavailable:
        'Un administrateur doit configurer la clé Melious d’Artemis avant qu’il puisse répondre.',
      unavailableForAdministrators:
        'Configurez la clé Melious d’Artemis dans les réglages pour commencer.',
      setUp: 'Ouvrir les réglages',
    },
    activity: {
      working: 'En cours',
      workingFor: (duration: string) => `En cours depuis ${duration}`,
      workedFor: (duration: string) => `A travaillé pendant ${duration}`,
      thought: 'Réflexion',
      thinking: 'Réflexion',
      steps: (count: number) => plural(count, '1 étape', `${count} étapes`),
      /** « 12 s », « 5 min 32 s ». */
      /** A time between two steps that none of them took. */
      waiting: 'Attente',
      /** How long a message sent meanwhile waited for the answer to take it. */
      waited: (time: string) => `a attendu ${time}`,
    },
    status: {
      searching: 'Recherche sur le web…',
      command: 'Exécution d’une commande…',
      files: 'Travail sur des fichiers…',
      drawing: 'Création d’une image…',
      thinking: 'Réflexion…',
      working: 'Travail en cours…',
      writing: 'Rédaction…',
    },
    /** Under the message just sent, once Artemis got it. */
    seen: 'Vu',
    steerPending: 'En attente de la fin de l’étape en cours',
    steerFiles: (count: number) => (count === 1 ? '1 fichier' : `${count} fichiers`),
    tools: TOOL_STEP_MESSAGES.fr,
    confirmation: {
      titles: {
        create: 'Ajouter ceci ?',
        update: 'Modifier ceci ?',
        delete: 'Supprimer ceci ?',
        operate: 'Faire ceci ?',
      },
      allow: 'Autoriser',
      deny: 'Refuser',
      allowAll: 'Autoriser toutes les modifications jusqu’à la fin de cette réponse',
      expires: 'Sans réponse sous 10 minutes, rien n’est modifié.',
      empty: 'Vide',
      failed: 'Votre réponse n’a pas pu être envoyée',
    },
  },
  embed: {
    signedOut: 'Connectez-vous pour demander à Artemis',
    signedInTitle: 'Vous êtes connecté',
    signedInDescription: 'Vous pouvez fermer cette fenêtre.',
  },
  visuals: {
    loadingImages: 'Chargement des images',
    rating: (rating: number) => `${rating.toLocaleString('fr')} / 5`,
  },
  search: {
    placeholder: 'Rechercher dans Artemis',
    conversations: 'Conversations',
    messages: 'Messages',
    recent: 'Conversations récentes',
  },
  settings: {
    title: 'Réglages',
    description: 'La façon dont Artemis vous répond, et ce qu’il retient de vous.',
    tabs: {
      memory: 'Mémoire',
      skills: 'Compétences',
      danger: 'Zone de danger',
      administration: 'Administration',
    },
    memory: {
      title: 'Mémoire',
      description:
        'Ce qu’Artemis a retenu à votre sujet, dans ses propres fichiers. Vous pouvez les lire, les corriger ou les supprimer.',
      loading: 'Chargement de la mémoire',
      loadFailed: 'La mémoire n’a pas pu être chargée',
      empty: 'Aucun souvenir pour l’instant',
      emptyDescription: 'Artemis retient ce qui en vaut la peine au fil de vos échanges.',
      updated: (date: string) => `Modifié le ${date}`,
      open: 'Ouvrir',
      delete: 'Oublier',
      actionsFor: (name: string) => `Actions pour ${name}`,
      forget: (name: string) => `Oublier ${name}`,
      forgetFailed: 'Le souvenir n’a pas pu être supprimé',
      fileDescription:
        'Artemis relit ce fichier au début de chaque nouvelle conversation. Vous pouvez le modifier librement.',
      content: 'Contenu',
      tooLong: (max: number) => `${max} caractères maximum.`,
      saveFailed: 'Le fichier n’a pas pu être enregistré',
    },
    skills: {
      title: 'Compétences',
      description:
        'Des instructions, scripts et ressources qu’Artemis utilise pour certaines tâches, chacune dans un dossier de son ordinateur contenant un fichier SKILL.md. Il peut aussi en écrire lui-même.',
      add: 'Ajouter une compétence',
      addHint:
        'Un fichier .zip contenant le dossier de la compétence, ou simplement son SKILL.md. Une compétence portant le même nom qu’une existante la remplace.',
      loading: 'Chargement des compétences',
      loadFailed: 'Les compétences n’ont pas pu être chargées',
      empty: 'Vous n’avez encore aucune compétence',
      emptyDescription:
        'Ajoutez-en une pour montrer à Artemis comment vous souhaitez qu’une tâche soit réalisée.',
      off: 'Désactivée',
      enable: 'Activer',
      disable: 'Désactiver',
      delete: 'Supprimer',
      actionsFor: (name: string) => `Actions pour ${name}`,
      turnOn: (name: string) => `Activer ${name}`,
      turnOff: (name: string) => `Désactiver ${name}`,
      remove: (name: string) => `Supprimer ${name}`,
      tooLarge: (megabytes: number) => `Une compétence ne peut pas dépasser ${megabytes} Mo.`,
      full: (max: number) =>
        `Vous ne pouvez pas avoir plus de ${max} compétences : supprimez-en une d’abord.`,
      uploadFailed: 'La compétence n’a pas pu être ajoutée',
      updateFailed: 'La compétence n’a pas pu être modifiée',
      removeFailed: 'La compétence n’a pas pu être supprimée',
    },
    conversations: {
      title: 'Supprimer toutes les conversations',
      description:
        'Chaque conversation sera définitivement supprimée, avec ses fichiers et ce qu’Artemis en a retenu. La conversation principale repart vide.',
      open: 'Supprimer toutes les conversations',
      dialogTitle: 'Supprimer toutes les conversations ?',
      dialogDescription:
        'Votre conversation principale et toutes vos conversations secondaires seront définitivement supprimées. Ceci est irréversible.',
      confirm: 'Tout supprimer',
      failed: 'Les conversations n’ont pas pu être supprimées',
    },
    forgetAll: {
      sectionTitle: 'Tout oublier',
      sectionDescription:
        'Artemis oublie tout ce qu’il sait sur vous. Vos conversations sont conservées.',
      open: 'Tout oublier',
      title: 'Tout oublier ?',
      description:
        'Tous les fichiers de la mémoire d’Artemis à votre sujet seront définitivement supprimés.',
      confirm: 'Tout oublier',
      failed: 'Artemis n’a pas pu tout oublier',
    },
    developer: {
      title: 'Mode développeur',
      description:
        'Réservé aux administrateurs. Montre où commencent et finissent les blocs compactés de tours de vos conversations, et ce qu’ils contiennent : un séparateur entre les blocs, et leurs détails au clic droit.',
      label: 'Mode développeur',
      hint: 'Désactivé par défaut. Vous seul le voyez : les autres comptes ne le voient jamais.',
      loadFailed: 'Le mode développeur n’a pas pu être chargé',
      saveFailed: 'Le mode développeur n’a pas pu être enregistré',
    },
    providers: {
      title: 'Fournisseurs',
      description:
        'Les services externes utilisés par Artemis, pour tous les utilisateurs. Seuls les administrateurs peuvent les voir et les configurer.',
      loadFailed: 'Les fournisseurs n’ont pas pu être chargés',
      emptyTitle: 'Aucun fournisseur',
      emptyDescription:
        'Ajoutez-en un avec sa clé API : Artemis a besoin d’un fournisseur de modèles pour répondre.',
      add: 'Ajouter un fournisseur',
      addDescription: 'Chaque fournisseur apporte ses fonctionnalités.',
      allAdded: 'Tous les fournisseurs sont configurés.',
      back: 'Revenir aux fournisseurs',
      names: {
        melious: 'Melious',
        mistral: 'Mistral AI',
        brave: 'Brave Search',
        openai: 'OpenAI',
        exa: 'Exa',
        typesafe: 'TypeSafe AI',
        anthropic: 'Anthropic',
        dormice: 'Dormice',
      },
      removeDescriptions: {
        melious:
          'Les conversations qui utilisent un modèle Melious ne répondront plus, et sa recherche web s’arrêtera, tant qu’il n’aura pas été reconfiguré.',
        mistral:
          'Les conversations qui utilisent un modèle Mistral ne répondront plus tant qu’il n’aura pas été reconfiguré.',
        brave: 'Les réponses n’afficheront plus d’images ni de produits.',
        openai:
          'Artemis ne pourra plus générer d’images ni transcrire en direct, et les conversations qui utilisent un modèle OpenAI ne répondront plus.',
        exa: 'Artemis ne cherchera plus sur le web avec Exa.',
        typesafe: 'Le niveau de raisonnement ne sera plus choisi automatiquement.',
        anthropic:
          'Les conversations qui utilisent un modèle Claude ne répondront plus tant qu’il n’aura pas été reconfiguré.',
        dormice:
          'Les ordinateurs ne fonctionneront plus, et la mémoire avec eux. Les sandboxes restent sur le serveur Dormice.',
      },
      keyDescriptions: {
        melious: 'Sa clé API, depuis votre compte Melious.',
        mistral: 'Sa clé API, depuis votre compte Mistral AI.',
        brave:
          'Jusqu’à trois clés sont utilisées à tour de rôle : l’erreur de crédit n’apparaît que lorsqu’elles sont toutes épuisées.',
        openai: 'Sa clé API, depuis votre compte OpenAI.',
        exa: 'Sa clé API, depuis votre compte Exa.',
        typesafe:
          'Sa clé API, depuis la console TypeSafe AI. Son modèle de décision, Jev, peut alors choisir le niveau de raisonnement à chaque message.',
        anthropic: 'Sa clé API, depuis votre compte Claude Console.',
        dormice: 'L’adresse de votre serveur Dormice et son jeton d’API.',
      },
      key: 'Clé API',
      address: 'Adresse du serveur',
      region: {
        label: (name: string) => `Lieu d’exécution de ${name}`,
        auto: 'Auto',
        eu: 'Europe',
        us: 'États-Unis',
        price: (factor: number) => `Prix ×${String(factor).replace('.', ',')}`,
      },
      keyTooShort: (length: number) => `Au moins ${length} caractères.`,
      options: (name: string) => `Gérer ${name}`,
      replaceKey: 'Remplacer la clé',
      addKey: 'Ajouter une clé',
      removeKey: (keyHint: string) => `Retirer la clé qui se termine par ${keyHint}`,
      remove: 'Retirer le fournisseur',
      keyRemoveFailed: 'La clé n’a pas pu être retirée',
      saved: (name: string) => `${name} enregistré`,
      saveFailed: 'Le fournisseur n’a pas pu être enregistré',
      removeTitle: (name: string) => `Retirer ${name} ?`,
      removeKeys: (count: number) =>
        count === 1 ? 'Sa clé sera retirée.' : `Les ${count} clés seront retirées.`,
      removeFailed: 'Le fournisseur n’a pas pu être retiré',
    },
    features: {
      title: 'Fonctionnalités',
      description: 'Quel fournisseur fait quoi, parmi ceux configurés ci-dessus.',
      loadFailed: 'Les fonctionnalités n’ont pas pu être chargées',
      none: 'Aucun fournisseur',
      builtin: 'Intégrée au modèle',
      saved: 'Choix enregistré',
      saveFailed: 'Le choix n’a pas pu être enregistré',
      levels: {
        none: 'Aucun',
        low: 'Faible',
        medium: 'Moyen',
        high: 'Élevé',
        xhigh: 'Très élevé',
        max: 'Maximal',
        auto: 'Auto - Jev - Typesafe AI',
      },
      names: {
        chat: 'Réponses',
        reasoning: 'Raisonnement',
        dictation: 'Dictée',
        images: 'Génération d’images',
        visuals: 'Images et produits',
        webSearch: 'Recherche web',
        sandbox: 'Ordinateur et mémoire',
      },
      descriptions: {
        chat: 'Le modèle des nouvelles conversations. Une conversation garde celui avec lequel elle a commencé.',
        reasoning: 'Combien le modèle réfléchit avant de répondre, retenu pour chaque modèle.',
        dictation: 'OpenAI écrit pendant que vous parlez ; Melious une fois que vous avez fini.',
        images: 'La génération et la retouche d’images.',
        visuals: 'Les images et produits trouvés sur le web.',
        webSearch:
          'Chercher et lire le web. Intégrée : celle du modèle, quand il en a une ; sinon Brave ou Exa.',
        sandbox: 'Une sandbox permanente par personne, et la mémoire qu’elle garde.',
      },
      price: (price: { currency: string; input: number; output: number }) =>
        `${price.input} / ${price.output} ${price.currency} par million de tokens (entrée / sortie)`,
    },
  },
};
