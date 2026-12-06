import * as vscode from 'vscode'

/** True inside Arduino IDE (Eclipse Theia 1.57), which ships the board API plugin. */
export function isArduinoHost(): boolean {
  return vscode.extensions.getExtension('dankeboy36.vscode-arduino-api') !== undefined
}
