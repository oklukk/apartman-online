import {createRoot}from'react-dom/client';import{App}from'../../../src/App';
if(!location.hash)location.hash='#/profilim/envanter';
createRoot(document.getElementById('preview-root')!).render(<App/>);
