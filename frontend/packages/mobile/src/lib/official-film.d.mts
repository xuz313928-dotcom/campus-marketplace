export type Film={id:string;watch:string;embed:string};
export function youtubeFilm(value:unknown):Film|null;
export function youtubeEmbed(value:unknown,options?:{autoplay?:boolean;origin?:string}):string;
export function youtubeApi():Promise<any>;
