/* The words of an answer's steps, in English and French: the same in every client. */

const en = {
  searched: (query: string) => `Searched “${query}”`,
  read: (site: string) => `Read ${site}`,
  ranCode: 'Ran code',
  ran: (command: string) => `Ran ${command}`,
  opened: (name: string) => `Opened ${name}`,
  wrote: (name: string) => `Wrote ${name}`,
  edited: (name: string) => `Edited ${name}`,
  memoryLooked: 'Looked through its memory',
  memoryRead: (name: string) => `Recalled ${name}`,
  memoryWrote: (name: string) => `Remembered in ${name}`,
  memoryForgot: (name: string) => `Forgot ${name}`,
  memoryRenamed: (from: string, to: string) => `Renamed ${from} to ${to} in its memory`,
  drewImage: (name: string) => `Drew ${name}`,
  used: (tool: string) => `Used ${tool}`,
  reacted: (emoji: string) => `Reacted ${emoji}`,
  stayedSilent: 'Stayed silent',
  exitCode: (code: number) => `Ended with code ${code}.`,
  /** A type's plural, lowercase, when it isn't known: "entities". */
  entities: 'entities',
  foundEntities: (plural: string) => `Looked through your ${plural}`,
  searchedEntities: (plural: string, query: string) => `Searched your ${plural} for “${query}”`,
  readEntity: (plural: string) => `Read one of your ${plural}`,
  readEntityFile: (plural: string) => `Read the content of one of your ${plural}`,
  describedType: (plural: string) => `Looked at what ${plural} hold`,
  createdEntity: (plural: string) => `Added to your ${plural}`,
  updatedEntity: (plural: string) => `Changed one of your ${plural}`,
  ranOperation: (operation: string, plural: string) =>
    `Ran ${operation.replaceAll('-', ' ')} on your ${plural}`,
  deletedEntity: (plural: string) => `Deleted one of your ${plural}`,
  ranPageAction: (action: string) => `Acted on the page: ${action}`,
};

/** The words of an answer's steps (`describeToolStep`), in one language. */
export type ToolStepMessages = typeof en;

const fr: ToolStepMessages = {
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
  drewImage: (name: string) => `Création de l’image ${name}`,
  used: (tool: string) => `Utilisation de ${tool}`,
  reacted: (emoji: string) => `Réaction ${emoji}`,
  stayedSilent: 'Silence',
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
  ranOperation: (operation: string, plural: string) =>
    `Action ${operation.replaceAll('-', ' ')} sur vos ${plural}`,
  deletedEntity: (plural: string) => `Suppression d’un élément de vos ${plural}`,
  ranPageAction: (action: string) => `Action sur la page : ${action}`,
};

/** The words of an answer's steps, by language. */
export const TOOL_STEP_MESSAGES = { en, fr } as const;
