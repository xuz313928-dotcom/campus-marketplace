export const startupStateEvent='campus-web-startup-state';

// The shell mounts once per document: refresh replays, in-app navigation does not.
export function claimWebStartup(path){
 return path==='/pages/home/index';
}
