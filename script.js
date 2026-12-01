// ================= SCRIPT.JS COMPLETO - LOJA =================
const URL_PLANILHA = 'https://script.google.com/macros/s/AKfycbxhMsZCKdMo2Z7iczKmX9wuMm6kDma5nExVUEjV6Ylp8BC0KzcvJepDAawezJCQmbg7/exec';

// ---------- NORMALIZAÇÃO ----------
function normalizar(txt){
  return String(txt||'').trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/\s+/g,'-').replace(/[^a-z0-9\-_]/g,'');
}
function chaveSolta(txt){
  return normalizar(txt).replace(/[-_]/g,'');
}
function pegar(o,...ns){
  for(const n of ns){
    const nn = normalizar(n);
    if(o && o[nn] !== undefined && o[nn] !== null && String(o[nn]).trim() !== '') return o[nn];
  }
  return '';
}
function normalizarLinhas(lista){
  return (lista||[]).map(row=>{
    const o={};
    Object.keys(row||{}).forEach(k=>{ o[normalizar(k)] = row[k]; });
    return o;
  });
}
function normalizarIdCat(id){
  return String(id||'').toUpperCase().replace(/[^A-Z0-9]/g,'').replace(/^CAT0+/,'CAT');
}

// ---------- CACHE ----------
let cacheMemoria = null;
function lerCacheLocal(){
  try{
    const raw = localStorage.getItem('loja_cache');
    if(!raw) return null;
    const obj = JSON.parse(raw);
    if(Date.now() - obj.tempo > 30*1000) return null;
    return obj.dados;
  }catch(e){ return null; }
}
function salvarCacheLocal(dados){
  try{ localStorage.setItem('loja_cache', JSON.stringify({tempo: Date.now(), dados: dados})); }catch(e){}
}

// ---------- PROCESSAR DADOS ----------
function processarDados(j){
  const listaP = normalizarLinhas(j.produtos);
  const listaV = normalizarLinhas(j.variacoes);
  const listaE = normalizarLinhas(j.estoque);
  const listaC = normalizarLinhas(j.categorias);

  const mapaCat = {};
  listaC.forEach(c=>{
    const id = normalizarIdCat(pegar(c,'id_categoria'));
    const nome = pegar(c,'categoria') || pegar(c,'nome') || '';
    if(id && nome) mapaCat[id] = nome;
  });

  const listaP2 = listaP.map(p=>{
    const idCat = normalizarIdCat(pegar(p,'id_categoria'));
    const nomeCat = mapaCat[idCat] || pegar(p,'categoria') || '';
    const preco = pegar(p,'preco_venda','preco') || 0;
    const precoCusto = pegar(p,'preco_custo') || 0;
    const foto = pegar(p,'imagem','fotos','foto','img') || '';
    return {
      ...p,
      categoria: nomeCat,
      categoria_exibir: nomeCat,
      preco_venda: preco,
      preco: preco,
      preco_custo: precoCusto,
      imagem: foto,
      fotos: foto
    };
  });

  const mapaEst = {};
  const mapaEstSolto = {};
  listaE.forEach(e=>{
    const q = Number(pegar(e,'estoque_atual')||pegar(e,'estoque')||pegar(e,'quantidade')||pegar(e,'qtd')||0) || 0;
    const idV = String(pegar(e,'id_variacao')||'');
    const skuV = String(pegar(e,'sku_variacao')||'');
    if(idV) mapaEst[idV] = q;
    if(skuV) mapaEst[skuV.toLowerCase()] = q;
    if(idV) mapaEstSolto[chaveSolta(idV)] = q;
    if(skuV) mapaEstSolto[chaveSolta(skuV)] = q;
  });

  const variacoesComEstoque = listaV.map(v=>{
    const idV = String(pegar(v,'id_variacao')||'');
    const skuV = String(pegar(v,'sku_variacao')||'');
    let q = mapaEst[idV];
    if(q === undefined) q = mapaEst[skuV.toLowerCase()];
    if(q === undefined) q = mapaEstSolto[chaveSolta(idV)];
    if(q === undefined) q = mapaEstSolto[chaveSolta(skuV)];
    if(q === undefined) q = Number(pegar(v,'estoque_atual')||pegar(v,'estoque')||pegar(v,'quantidade')||pegar(v,'qtd')||0) || 0;
    return { ...v, estoque: q, estoque_atual: q };
  });

  return { produtos: listaP2, variacoes: variacoesComEstoque, estoque: listaE, categorias: listaC };
}

// ---------- BUSCAR ----------
async function buscarDados(){
  if(cacheMemoria) return cacheMemoria;
  const local = lerCacheLocal();
  if(local){
    cacheMemoria = processarDados(local);
    fetch(URL_PLANILHA + '?t=' + Date.now(), { cache: 'no-store' })
      .then(r=>r.json())
      .then(j=>{ cacheMemoria = processarDados(j); salvarCacheLocal(j); })
      .catch(()=>{});
    return cacheMemoria;
  }
  const j = await fetch(URL_PLANILHA + '?t=' + Date.now(), { cache: 'no-store' }).then(r=>r.json());
  salvarCacheLocal(j);
  cacheMemoria = processarDados(j);
  return cacheMemoria;
}

// ---------- PRODUTO <-> VARIAÇÃO - SEM MISTURAR ----------
function chaveProduto(prod){
  return chaveSolta(pegar(prod,'id_produto','id','slug') || pegar(prod,'nome','produto') || '');
}
function variacoesDoProduto(prod, listaV){
  const idProd = chaveSolta(pegar(prod,'id_produto','id')||'');
  const nomeProd = chaveSolta(pegar(prod,'nome','produto')||'');
  const skuProd = chaveSolta(pegar(prod,'sku')||'');
  let vars = [];
  if(idProd) vars = listaV.filter(v=> chaveSolta(pegar(v,'id_produto')||'') === idProd);
  if(!vars.length && nomeProd) vars = listaV.filter(v=> chaveSolta(pegar(v,'produto')||pegar(v,'nome_produto')||'') === nomeProd);
  if(!vars.length && skuProd) vars = listaV.filter(v=> chaveSolta(pegar(v,'sku')||'') === skuProd);
  return vars;
}

// ---------- HELPERS PRO INDEX.HTML ----------
function tamanhosDoProduto(prod, listaV){
  const vars = variacoesDoProduto(prod, listaV);
  const lista = vars.map(v=> String(pegar(v,'tamanho')||'').trim().toUpperCase()).filter(t=> t && t !== 'N SEI' && t !== 'NAO SEI' && t !== 'NÃO SEI' && t.length <= 4);
  return [...new Set(lista)];
}
function coresDoProduto(prod, listaV){
  const vars = variacoesDoProduto(prod, listaV);
  const lista = vars.map(v=> String(pegar(v,'cor')||'').trim()).filter(c=> c);
  return [...new Set(lista)];
}
function estoqueDoProduto(prod, listaV){
  const vars = variacoesDoProduto(prod, listaV);
  return vars.reduce((s,v)=> s + (Number(v.estoque)||0), 0);
}
function irParaProduto(slug){
  sessionStorage.setItem('produto_atual', JSON.stringify({ slug: slug }));
  location.href = 'produto.html?produto=' + encodeURIComponent(slug);
}
