import type { Translation } from '@ismou-workspace/translations';
import type { ArtemisMessages } from './en';

const plural = (count: number, one: string, many: string) => (count <= 1 ? one : many);

export const fr: Translation<ArtemisMessages> = {
  layout: {
    appName: 'Artemis',
    navigation: 'Artemis',
    newConversation: 'Nouvelle conversation',
    settings: 'Réglages',
    projects: 'Projets',
    newProject: 'Nouveau projet',
    noProjects: 'Regroupez vos conversations avec des instructions et des fichiers communs.',
    conversations: 'Conversations',
    noConversations: 'Vos conversations s’afficheront ici.',
    backToArtemis: 'Revenir à Artemis',
  },
  conversations: {
    untitled: 'Nouvelle conversation',
    notFound: 'Conversation introuvable',
    notFoundDescription: 'Elle a été supprimée, ou vous n’y avez pas accès.',
    startNew: 'Commencer une conversation',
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
    moveToProject: 'Déplacer vers un projet',
    removeFromProject: 'Retirer du projet',
    moveFailed: (title: string) => `« ${title} » n’a pas pu être déplacée`,
    running: 'Artemis répond',
    unread: 'Nouvelle réponse',
  },
  projects: {
    notFound: 'Projet introuvable',
    notFoundDescription: 'Il a été supprimé, ou vous n’y avez pas accès.',
    startNew: 'Commencer une conversation',
    loadFailed: 'Les projets n’ont pas pu être chargés',
    conversations: 'Conversations',
    form: {
      createTitle: 'Nouveau projet',
      editTitle: 'Modifier le projet',
      description:
        'Les conversations du projet suivent ses instructions, et Artemis peut y utiliser ses fichiers.',
      name: 'Nom',
      invalidName: (max: number) => `Le nom ne doit pas dépasser ${max} caractères.`,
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
      instructions: 'Instructions',
      instructionsHint:
        'Ce qu’Artemis doit savoir ou respecter dans les conversations de ce projet.',
      instructionsPlaceholder: 'Le jardin fait 40 m², exposé plein sud.',
      instructionsTooLong: (max: number) => `${max} caractères maximum.`,
      failed: 'Le projet n’a pas pu être enregistré',
    },
    delete: {
      title: (name: string) => `Supprimer « ${name} » ?`,
      description:
        'Le projet et ses fichiers seront définitivement supprimés. Ses conversations sont conservées, en dehors de tout projet.',
      failed: 'Le projet n’a pas pu être supprimé',
    },
    files: {
      title: 'Fichiers',
      add: 'Ajouter des fichiers',
      empty:
        'Ajoutez les fichiers utiles aux conversations de ce projet. Artemis peut aussi y enregistrer les siens.',
      savedByArtemis: 'Enregistré par Artemis',
      remove: (name: string) => `Retirer ${name}`,
      tooLarge: (megabytes: number) => `Ces fichiers dépassent ${megabytes} Mo.`,
      uploadFailed: 'Certains fichiers n’ont pas pu être ajoutés',
      removeFailed: 'Le fichier n’a pas pu être retiré',
      loadFailed: 'Les fichiers n’ont pas pu être chargés',
    },
  },
  chat: {
    efforts: {
      label: 'Effort',
      names: {
        low: 'Faible',
        medium: 'Moyen',
        high: 'Élevé',
        max: 'Max',
      },
      hints: {
        low: 'Réponses rapides',
        medium: 'Tâches courantes',
        high: 'Travail complexe',
        max: 'Les problèmes les plus difficiles',
      },
    },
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
    retry: 'Régénérer',
    stopped: 'Réponse interrompue.',
    answerFailed: 'La réponse a échoué',
    sendFailed: 'Un problème est survenu',
    unknownError: 'Un problème est survenu.',
    attachmentTooLarge: (name: string, megabytes: number) => `${name} dépasse ${megabytes} Mo.`,
    attachmentFailed: (name: string, reason: string) => `${name} n’a pas pu être joint : ${reason}`,
    dictationFailed: 'Votre dictée n’a pas pu être transcrite',
    longConversation:
      'Cette conversation est longue : chaque réponse coûte désormais cinq fois plus cher. Commencez-en une nouvelle pour réduire les coûts.',
    intro: {
      mascot: 'Artemis',
      unavailable:
        'Un administrateur doit configurer la clé Claude d’Artemis avant qu’il puisse répondre.',
      unavailableForAdministrators:
        'Configurez la clé Claude d’Artemis dans les réglages pour commencer.',
      setUp: 'Ouvrir les réglages',
    },
    temporary: {
      title: 'Conversation temporaire',
      modes: {
        personalized: 'Personnalisée',
        unpersonalized: 'Non personnalisée',
      },
      hints: {
        personalized: 'Artemis vous connaît, mais ne retient rien',
        unpersonalized: 'Artemis ne sait rien de vous',
      },
      notPersonalized: 'Non personnalisée',
      notice:
        'Elle n’apparaît pas dans votre historique, n’alimente pas la mémoire d’Artemis et sera supprimée une heure après que vous l’aurez quittée.',
      anonymous: 'Ici, Artemis ne sait rien de vous.',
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
    tools: {
      searched: (query: string) => `Recherche « ${query} »`,
      read: (site: string) => `Lecture de ${site}`,
      ranCode: 'Exécution de code',
      ran: (command: string) => `Exécution de ${command}`,
      opened: (name: string) => `Ouverture de ${name}`,
      wrote: (name: string) => `Écriture de ${name}`,
      edited: (name: string) => `Modification de ${name}`,
      memoryLooked: 'Consultation de la mémoire',
      memoryRead: (name: string) => `Lecture de ${name} en mémoire`,
      memoryWrote: (name: string) => `Mémorisé dans ${name}`,
      memoryForgot: (name: string) => `${name} oublié`,
      memoryRenamed: (from: string, to: string) => `${from} renommé en ${to} en mémoire`,
      savedToProject: (name: string) => `${name} enregistré dans le projet`,
      drewImage: (name: string) => `Création de l’image ${name}`,
      used: (tool: string) => `Utilisation de ${tool}`,
      exitCode: (code: number) => `La commande s’est terminée avec le code ${code}.`,
      entities: 'éléments',
      foundEntities: (plural: string) => `Consultation de vos ${plural}`,
      searchedEntities: (plural: string, query: string) =>
        `Recherche de « ${query} » dans vos ${plural}`,
      readEntity: (plural: string) => `Lecture d’un élément de vos ${plural}`,
      readEntityFile: (plural: string) => `Lecture du contenu d’un élément de vos ${plural}`,
      describedType: (plural: string) => `Examen du contenu des ${plural}`,
      createdEntity: (plural: string) => `Ajout à vos ${plural}`,
      updatedEntity: (plural: string) => `Modification d’un élément de vos ${plural}`,
      deletedEntity: (plural: string) => `Suppression d’un élément de vos ${plural}`,
      ranPageAction: (action: string) => `Action sur la page : ${action}`,
    },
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
    newConversation: 'Nouvelle conversation',
    placeholder: 'Demander à Artemis',
    signedOut: 'Connectez-vous pour demander à Artemis',
    answer: 'La réponse d’Artemis',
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
      general: 'Général',
      memory: 'Mémoire',
      skills: 'Compétences',
      administration: 'Administration',
    },
    preferences: {
      title: 'Vos préférences',
      description: 'Elles s’appliquent à toutes vos nouvelles conversations.',
      loadFailed: 'Vos préférences n’ont pas pu être chargées',
      instructions: 'Instructions',
      instructionsHint:
        'Ce qu’Artemis doit savoir sur vous, ou la façon dont il doit vous répondre.',
      instructionsPlaceholder: 'Je suis enseignant à Lyon. Réponds brièvement, en français.',
      instructionsTooLong: (max: number) => `${max} caractères maximum.`,
      effort: 'Effort',
      effortHint:
        'Le temps de réflexion d’Artemis avant de répondre, dans les nouvelles conversations. Vous pouvez le changer dans chaque conversation.',
      memory: 'Mémoriser ce que je dis à Artemis',
      memoryHint:
        'Artemis retient ce qu’il apprend sur vous au fil des conversations, et s’en souvient dans les suivantes.',
      saved: 'Préférences enregistrées',
      saveFailed: 'Vos préférences n’ont pas pu être enregistrées',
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
        'Des instructions, scripts et ressources qu’Artemis utilise pour certaines tâches, chacune dans un dossier contenant un fichier SKILL.md. Les compétences d’Anthropic lui permettent aussi de créer des fichiers Excel, PowerPoint, Word et PDF.',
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
    services: {
      title: 'Services',
      description:
        'Les services externes utilisés par Artemis, pour tous les utilisateurs. Seuls les administrateurs peuvent les voir et les configurer.',
      loadFailed: 'Les services n’ont pas pu être chargés',
      names: {
        anthropic: 'Claude',
        brave: 'Brave Search',
        groq: 'Groq',
        openai: 'OpenAI',
      },
      descriptions: {
        anthropic:
          'Le modèle d’IA d’Anthropic qui fait fonctionner Artemis : il répond, fait des recherches sur le web, exécute du code, crée des fichiers et mémorise ce que vous lui confiez. Indispensable.',
        brave:
          'La recherche d’images, pour qu’Artemis affiche des photos et des produits dans ses réponses.',
        groq: 'La transcription vocale (Whisper Large v3), pour dicter ses messages.',
        openai:
          'La génération et la retouche d’images (GPT Image). Sert aussi à la transcription vocale (GPT-Transcribe) si Groq n’est pas configuré.',
      },
      removeDescriptions: {
        anthropic: 'Artemis ne pourra plus répondre tant que Claude n’aura pas été reconfiguré.',
        brave: 'Les réponses n’afficheront plus d’images ni de produits.',
        groq: 'La dictée ne fonctionnera plus, sauf si OpenAI est configuré.',
        openai:
          'Artemis ne pourra plus générer d’images, et la dictée ne fonctionnera plus si Groq n’est pas configuré.',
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
