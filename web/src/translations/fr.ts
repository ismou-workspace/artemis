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
  agents: {
    section: 'Agents',
    new: 'Nouvel agent',
    full: (max: number) => `Un compte détient ${max} agents au maximum : supprimez-en un d’abord.`,
    none: 'Vos agents s’afficheront ici.',
    running: 'Rédige une réponse',
    unread: 'Nouvelle réponse',
    placeholder: (name: string) => `Écrire à ${name}`,
    loadFailed: 'Les agents n’ont pas pu être chargés',
    notFound: 'Agent introuvable',
    notFoundDescription: 'Il a été supprimé, ou vous n’y avez pas accès.',
    back: 'Revenir à Artemis',
    emptyTitle: 'Aucun agent pour l’instant',
    emptyDescription:
      'Un agent est un assistant à part : un nom, une couleur, une forme, et sa conversation avec vous.',
    form: {
      createTitle: 'Nouvel agent',
      editTitle: 'Modifier l’agent',
      description:
        'Son nom, sa couleur et sa forme, puis ce qu’on lui demande d’être et de faire. Sa conversation reste telle quelle.',
      name: 'Nom',
      invalidName: (max: number) => `Donnez-lui un nom de 1 à ${max} caractères.`,
      next: 'Suivant',
      back: 'Retour',
      instructions: 'Instructions',
      instructionsHint:
        'Données à chaque message de sa conversation : son rôle, son ton, ce qu’il fait ou évite.',
      invalidInstructions: (max: number) => `Gardez les instructions à ${max} caractères au plus.`,
      color: 'Couleur',
      colors: {
        blue: 'Bleu',
        cyan: 'Turquoise',
        green: 'Vert',
        violet: 'Violet',
        yellow: 'Jaune',
        orange: 'Orange',
        red: 'Rouge',
      },
      form: 'Forme',
      forms: {
        blob: 'Blob',
        round: 'Rond',
        squircle: 'Squircle',
        flower: 'Fleur',
        star: 'Étoile',
        cloud: 'Nuage',
      },
      failed: 'L’agent n’a pas pu être enregistré',
    },
    delete: {
      title: (name: string) => `Supprimer « ${name} » ?`,
      description:
        'L’agent et sa conversation, ainsi que leurs fichiers, seront définitivement supprimés.',
      failed: 'L’agent n’a pas pu être supprimé',
    },
  },
  assistant: {
    placeholder: 'Demandez ce que vous voulez à Artemis…',
    thinking: 'Réflexion…',
    followUp: 'Poursuivre',
    answer: 'La réponse d’Artemis',
  },
  conversations: {
    untitled: 'Nouvelle conversation',
    notFound: 'Conversation introuvable',
    notFoundDescription: 'Elle a été supprimée, ou vous n’y avez pas accès.',
    startNew: 'Revenir à Artemis',
    loadFailed: 'La conversation n’a pas pu être chargée',
    followUpPlaceholder: 'Poursuivre la conversation…',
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
    copyFullAnswer: 'Copier la réponse entière',
    regenerate: 'Régénérer',
    seeSteps: 'Voir les étapes',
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
    versions: 'Versions',
    version: (number: number) => `Version ${number}`,
    stopped: 'Réponse interrompue.',
    answerFailed: 'La réponse a échoué',
    sendFailed: 'Un problème est survenu',
    unknownError: 'Un problème est survenu.',
    attachmentTooLarge: (name: string, megabytes: number) => `${name} dépasse ${megabytes} Mo.`,
    attachmentFailed: (name: string, reason: string) => `${name} n’a pas pu être joint : ${reason}`,
    dictationFailed: 'Votre dictée n’a pas pu être transcrite',
    longConversation:
      'Cette conversation est longue. En commencer une nouvelle réduit le contexte envoyé à Melious.',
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
      thoughtFor: (duration: string) => `A réfléchi pendant ${duration}`,
      thoughtBriefly: 'A réfléchi moins d’une seconde',
      thinking: 'Réflexion',
      thinkingFor: (duration: string) => `Réfléchit depuis ${duration}`,
      steps: (count: number) => plural(count, '1 étape', `${count} étapes`),
      /** « 12 s », « 5 min 32 s ». */
      duration: (seconds: number) =>
        seconds < 60 ? `${seconds} s` : `${Math.floor(seconds / 60)} min ${seconds % 60} s`,
    },
    tools: TOOL_STEP_MESSAGES.fr,
    confirmation: {
      titles: {
        create: 'Ajouter ceci ?',
        update: 'Modifier ceci ?',
        delete: 'Supprimer ceci ?',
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
    agents: 'Agents',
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
        'Des instructions, scripts et ressources qu’Artemis utilise pour certaines tâches, chacune dans un dossier contenant un fichier SKILL.md.',
      add: 'Ajouter une compétence',
      addHint:
        'Un fichier .zip contenant le dossier de la compétence, ou simplement son SKILL.md. Une compétence portant le même nom qu’une existante la remplace.',
      loading: 'Chargement des compétences',
      loadFailed: 'Les compétences n’ont pas pu être chargées',
      empty: 'Vous n’avez encore aucune compétence',
      emptyDescription:
        'Ajoutez-en une pour montrer à Artemis comment vous souhaitez qu’une tâche soit réalisée.',
      off: 'Désactivée',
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
    services: {
      title: 'Services',
      description:
        'Les services externes utilisés par Artemis, pour tous les utilisateurs. Seuls les administrateurs peuvent les voir et les configurer.',
      loadFailed: 'Les services n’ont pas pu être chargés',
      names: {
        melious: 'Melious',
        brave: 'Brave Search',
        openai: 'OpenAI',
      },
      descriptions: {
        melious:
          'GLM 5.3 Flash répond, recherche sur le web, exécute du code et transcrit la voix. Artemis en a besoin pour fonctionner.',
        brave:
          'La recherche d’images, pour qu’Artemis affiche des photos et des produits dans ses réponses.',
        openai: 'La génération et la retouche d’images (GPT Image).',
      },
      removeDescriptions: {
        melious:
          'Artemis ne pourra plus répondre ni transcrire la voix tant que Melious n’aura pas été reconfiguré.',
        brave: 'Les réponses n’afficheront plus d’images ni de produits.',
        openai: 'Artemis ne pourra plus générer d’images.',
      },
      configured: 'Configuré',
      notConfigured: 'Non configuré',
      key: 'Clé',
      keyReplaced: 'La nouvelle clé remplacera celle déjà enregistrée.',
      keyTooShort: (length: number) => `Au moins ${length} caractères.`,
      saved: (name: string) => `${name} enregistré`,
      saveFailed: 'Le service n’a pas pu être enregistré',
      removeTitle: (name: string) => `Retirer ${name} ?`,
      removeFailed: 'Le service n’a pas pu être retiré',
    },
  },
};
