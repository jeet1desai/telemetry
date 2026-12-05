// ==============================
//  ConfigContext — Environment-Backed API & Web Origins (.env)
// ==============================
import React, { createContext, useContext } from 'react';
import { getDefaultServerOrigin, getDefaultWebOrigin } from '../utils/config';

interface ConfigContextValue {
  serverOrigin: string;
  webOrigin: string;
  ready: boolean;
}

const serverOrigin = getDefaultServerOrigin();
const webOrigin = getDefaultWebOrigin(serverOrigin);

const ConfigContext = createContext<ConfigContextValue>({
  serverOrigin,
  webOrigin,
  ready: true,
});

export function ConfigProvider({ children }: { children: React.ReactNode }) {
  return (
    <ConfigContext.Provider value={{ serverOrigin, webOrigin, ready: true }}>
      {children}
    </ConfigContext.Provider>
  );
}

export function useConfig() {
  return useContext(ConfigContext);
}
