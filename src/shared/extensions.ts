export interface ExtensionCommand {
  name: string;
  description: string;
  shortcut: string;
}

export interface BrowserExtension {
  id: string;
  name: string;
  version: string;
  enabled: boolean;
  pinned: boolean;
  storeId?: string;
  description: string;
  icon: string | null;
  hasPopup: boolean;
  hosts: string[];
  commands: ExtensionCommand[];
}

export interface ExtensionCatalog {
  items: BrowserExtension[];
  pinNew: boolean;
}

export interface ExtensionResult {
  ok: boolean;
  error?: string;
  extension?: BrowserExtension;
}

export interface AdblockState {
  enabled: boolean;
  blocked: number;
  pageBlocked: number;
  pageHost: string;
  skipped: number;
  ready: boolean;
}
