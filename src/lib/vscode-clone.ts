/** The L4 extension for VS Code. */
export const EXTENSION_ID = "legalese.l4-vscode";
export const EXTENSION_URL = `https://marketplace.visualstudio.com/items?itemName=${EXTENSION_ID}`;

/** Opens VS Code, which hands the link to the extension (and offers to
 *  install it when it isn't installed): clone the repository at `url`, or
 *  only `folder` of it. */
export function cloneLink(url: string, folder?: string): string {
  const query = new URLSearchParams(folder ? { url, folder } : { url });
  return `vscode://${EXTENSION_ID}/clone?${query}`;
}
