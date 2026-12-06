import type { Translation } from '@ismou-workspace/translations';
import type { ArtemisMessages } from './en';

const plural = (count: number, one: string, many: string) => (count <= 1 ? one : many);

export const fr: Translation<ArtemisMessages> = {
  layout: {
    appName: 'Artemis',
    navigation: 'Artemis',
    newConversation: 'Nouvelle conversation',
    settings: 'Réglages',
    conversations: 'Conversations',
    noConversations: 'Vos conversations s’afficheront ici.',
    backToArtemis: 'Revenir à Artemis',
  },
  conversations: {
    untitled: 'Nouvelle conversation',
    notFound: 'Conversation introuvable',
    notFoundDescription: 'Elle a été supprimée, ou elle n’a jamais été la vôtre.',
    startNew: 'Commencer une conversation',
    loadFailed: 'La conversation n’a pas pu être chargée',
    rename: {
      title: 'Renommer la conversation',
      name: 'Nom',
      invalidTitle: 'Donnez-lui un nom de 200 caractères au plus.',
      failed: 'La conversation n’a pas pu être renommée',
    },
    delete: {
      title: (title: string) => `Supprimer « ${title} » ?`,
      description:
        'La conversation disparaît définitivement, avec ses fichiers et ce qu’Artemis en a retenu.',
      failed: 'La conversation n’a pas pu être supprimée',
    },
  },
  chat: {
    efforts: {
      label: 'Effort',
      names: {
        auto: 'Auto',
        low: 'Faible',
        medium: 'Moyen',
        high: 'Élevé',
      },
      hints: {
        auto: 'Artemis choisit pour chaque réponse',
        low: 'Réponses rapides',
        medium: 'Tâches courantes',
        high: 'Travail complexe',
      },
    },
    placeholder: 'Demandez ce que vous voulez à Artemis',
    attach: 'Joindre des fichiers',
    dropFiles: 'Déposez des fichiers pour les joindre',
    send: 'Envoyer',
    editMessage: 'Votre message',
    copy: 'Copier',
    copied: 'Copié',
    edit: 'Modifier',
    retry: 'Réécrire',
    stopped: 'Arrêtée.',
    answerFailed: 'La réponse a échoué',
    sendFailed: 'Un problème est survenu',
    unknownError: 'Un problème est survenu.',
    attachmentTooLarge: (name: string, megabytes: number) => `${name} dépasse ${megabytes} Mo.`,
    attachmentFailed: (name: string, reason: string) => `${name} n’a pas pu être joint : ${reason}`,
    intro: {
      mascot: 'Artemis',
      unavailable:
        'Un administrateur doit donner sa clé Claude à Artemis avant qu’il puisse répondre.',
      unavailableForAdministrators:
        'Donnez sa clé Claude à Artemis dans les réglages pour commencer.',
      setUp: 'Ouvrir les réglages',
    },
    activity: {
      working: 'En cours',
      thought: 'Réflexion',
      thinking: 'Réflexion',
      steps: (count: number) => plural(count, '1 étape', `${count} étapes`),
      remembered: (count: number) =>
        plural(count, '1 souvenir rappelé', `${count} souvenirs rappelés`),
    },
    tools: {
      searched: (query: string) => `Recherche « ${query} »`,
      read: (site: string) => `Lecture de ${site}`,
      ran: (command: string) => `Exécution de ${command}`,
      opened: (path: string) => `Ouverture de ${path}`,
      wrote: (path: string) => `Écriture de ${path}`,
      edited: (path: string) => `Modification de ${path}`,
      shared: (name: string) => `Partage de ${name}`,
      searchedMemory: (query: string) => `Recherche en mémoire « ${query} »`,
      askedMemory: (question: string) => `Question à la mémoire « ${question} »`,
      savedMemory: 'Conversation enregistrée en mémoire',
      used: (tool: string) => `Utilisation de ${tool}`,
      exitCode: (code: number) => `Terminée avec le code ${code}.`,
    },
  },
  visuals: {
    loadingImages: 'Chargement des images',
    rating: (rating: number) => `${rating.toLocaleString('fr')} / 5`,
  },
  settings: {
    title: 'Réglages',
    description: 'Comment Artemis vous répond, et ce dont il se souvient.',
    tabs: {
      general: 'Général',
      memory: 'Mémoire',
      administration: 'Administration',
    },
    preferences: {
      title: 'Vos préférences',
      description: 'Elles s’appliquent à chaque conversation que vous commencez.',
      loadFailed: 'Vos préférences n’ont pas pu être chargées',
      instructions: 'Instructions',
      instructionsHint: 'Ce qu’Artemis doit savoir de vous, ou comment il doit répondre.',
      instructionsPlaceholder: 'Je suis enseignant à Lyon. Réponds brièvement, en français.',
      instructionsTooLong: (max: number) => `${max} caractères au plus.`,
      effort: 'Effort',
      effortHint:
        'À quel point Artemis réfléchit avant de répondre, dans les nouvelles conversations. Vous pouvez en choisir un autre dans chacune.',
      memory: 'Retenir ce que je dis à Artemis',
      memoryHint:
        'Artemis apprend de chaque conversation une fois que vous la quittez, et s’en souvient ensuite.',
      memoryUnavailable:
        'La mémoire n’est pas configurée : un administrateur donne un serveur Hindsight à Artemis.',
      saved: 'Préférences enregistrées',
      saveFailed: 'Vos préférences n’ont pas pu être enregistrées',
    },
    memory: {
      title: 'Mémoire',
      description:
        'Ce dont Artemis se souvient à votre sujet. Faites-lui oublier ce qu’il ne doit pas garder.',
      search: 'Rechercher dans la mémoire',
      loading: 'Chargement des souvenirs',
      loadFailed: 'Les souvenirs n’ont pas pu être chargés',
      empty: 'Aucun souvenir pour l’instant',
      emptyDescription: 'Artemis apprend de chaque conversation une fois que vous la quittez.',
      noMatch: 'Aucun souvenir ne correspond',
      showMore: 'Afficher plus',
      forget: 'Oublier',
    },
    forgetAll: {
      sectionTitle: 'Tout oublier',
      sectionDescription:
        'Artemis oublie tout ce dont il se souvient à votre sujet. Vos conversations restent.',
      open: 'Tout oublier',
      title: 'Tout oublier ?',
      description: 'Tout ce dont Artemis se souvient à votre sujet disparaît définitivement.',
      confirm: 'Tout oublier',
      failed: 'Artemis n’a pas pu oublier',
    },
    services: {
      title: 'Services',
      description:
        'Les services qu’Artemis utilise, pour tout le monde : seuls les administrateurs les voient et les règlent.',
      loadFailed: 'Les services n’ont pas pu être chargés',
      names: {
        anthropic: 'Claude',
        hindsight: 'Hindsight',
        e2b: 'E2B',
        exa: 'Exa',
        brave: 'Brave Search',
        typesafe: 'TypeSafe',
      },
      descriptions: {
        anthropic: 'Les modèles d’Anthropic répondent. Artemis en a besoin pour fonctionner.',
        hindsight:
          'Un serveur de mémoire : Artemis se souvient des personnes d’une conversation à l’autre.',
        e2b: 'Un bac à sable : Artemis exécute du code, lit les fichiers joints et crée des fichiers. Dans le cloud d’E2B, ou hébergé chez vous.',
        exa: 'La recherche web : Artemis cherche et lit sur le web.',
        brave: 'La recherche d’images : Artemis montre des images et des produits.',
        typesafe:
          'Jev, un modèle de décision : il choisit à quel point Artemis réfléchit quand l’effort est Auto. Sans lui, Auto répond avec un effort moyen.',
      },
      removeDescriptions: {
        anthropic: 'Artemis ne répond plus jusqu’à ce que Claude soit de nouveau configuré.',
        hindsight:
          'Artemis ne retient plus rien. Ce que le serveur garde y reste jusqu’à ce qu’il soit de nouveau configuré.',
        e2b: 'Artemis n’exécute plus de code et ne crée plus de fichiers.',
        exa: 'Artemis ne cherche plus sur le web.',
        brave: 'Les réponses ne montrent plus d’images ni de produits.',
        typesafe: 'Les réponses Auto sont écrites avec un effort moyen.',
      },
      configured: 'Configuré',
      notConfigured: 'Non configuré',
      url: 'Adresse',
      urlHints: {
        hindsight: 'Où Artemis joint le serveur Hindsight.',
        e2b: 'L’API d’un E2B hébergé chez vous. Laissez-la vide pour le cloud d’E2B.',
      },
      sandboxUrl: 'Adresse des bacs à sable',
      sandboxUrlHint: 'Où ses bacs à sable sont joints, s’ils ne sont pas à l’adresse ci-dessus.',
      key: 'Clé',
      keyKept: 'Laissez-la vide pour garder la clé enregistrée.',
      keyOptional: 'Seulement si le serveur en demande une.',
      keyTooShort: (length: number) => `${length} caractères au moins.`,
      saved: (name: string) => `${name} enregistré`,
      saveFailed: 'Le service n’a pas pu être enregistré',
      removeTitle: (name: string) => `Retirer ${name} ?`,
      removeFailed: 'Le service n’a pas pu être retiré',
    },
  },
};
