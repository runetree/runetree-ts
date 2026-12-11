import {defineConfig} from 'vite';
import {mkdirSync, writeFileSync} from 'node:fs';
export default defineConfig(({mode}) => {
  const variant = mode === 'small' || mode === 'full' ? mode : 'editor';
  return {base: './', plugins: [{name: 'measure-retained-modules', generateBundle(_options, bundle) {
    const chunks = Object.values(bundle).filter(item => item.type === 'chunk');
    const modules = chunks.flatMap(chunk => Object.entries(chunk.modules).map(([id, details]) => ({
      id: id.replaceAll('\\', '/').replace(process.cwd().replaceAll('\\', '/'), '.'),
      renderedLength: details.renderedLength, renderedExports: details.renderedExports,
      moduleSideEffects: this.getModuleInfo(id)?.moduleSideEffects,
    })));
    mkdirSync('reports', {recursive: true});
    writeFileSync('reports/modules-' + variant + '.json', JSON.stringify(modules, null, 2));
  }}], build: {target: 'es2022', minify: 'oxc', sourcemap: false,
    modulePreload: {polyfill: false}, outDir: variant === 'editor' ? 'dist' : 'dist-' + variant,
    ...(variant === 'editor' ? {} : {rolldownOptions: {input: variant + '.ts'}}),
  }};
});
