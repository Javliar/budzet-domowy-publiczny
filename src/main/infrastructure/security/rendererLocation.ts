/** A development URL must never replace the bundled UI in a distributed application. */
export function developmentRendererUrl(packaged:boolean,value?:string):string | null {
  return !packaged && value ? value : null;
}
