import { eq } from 'drizzle-orm';
import type { ArtemisDatabase } from '../../database/artemis-database';
import { webPictures } from './web-picture.entity';

export function createWebPictureRepository(database: ArtemisDatabase) {
  return {
    /** The id of the picture at `url`, given once and kept. */
    replace(url: string): string {
      database
        .insert(webPictures)
        .values({ url, createdAt: new Date() })
        .onConflictDoNothing({ target: webPictures.url })
        .run();
      const row = database
        .select({ id: webPictures.id })
        .from(webPictures)
        .where(eq(webPictures.url, url))
        .get();
      if (!row) throw new Error(`The picture at ${url} was not recorded.`);
      return row.id;
    },

    /** Where the picture is on the web. */
    findUrl(pictureId: string): string | undefined {
      return database
        .select({ url: webPictures.url })
        .from(webPictures)
        .where(eq(webPictures.id, pictureId))
        .get()?.url;
    },
  };
}

export type WebPictureRepository = ReturnType<typeof createWebPictureRepository>;
