// Núcleo comum aos sites de Produtos e de Projetos: mapa, rotas, painel e
// apresentação. O arquivo é IDÊNTICO nos dois repositórios: mudou num, copie no
// outro. O que é próprio de cada site fica em js/main.js e css/site.css.

const CHAVE_MAPA = 'tLpO7P2cZG0MPIqHCFYJ'
export const URL_ESTILO = `https://api.maptiler.com/maps/dataviz-light/style.json?key=${CHAVE_MAPA}`
const URL_MAPLIBRE = './vendor/maplibre-gl-4.7.1.js'
const PRAZO_REDE = 20 * 1000
const ESPERA_DA_VISTA = 1500
const ZOOM_MAXIMO = 9.5
const TEMPO_APRESENTACAO = 7 * 1000
const FONTE = 'lote'
const FONTE_TEXTO = 'lote-centros'

/* ---------- utilidades ---------- */

/** Cria um elemento. Filho de texto entra como texto, nunca como HTML. */
export const cria = (tag, atributos = {}, ...filhos) => {
    const el = document.createElement(tag)
    for (const [nome, valor] of Object.entries(atributos)) {
        if (valor === undefined || valor === null || valor === false) continue
        if (nome.startsWith('on')) el.addEventListener(nome.slice(2), valor)
        else if (nome === 'estilo') for (const [p, v] of Object.entries(valor)) el.style.setProperty(p, v)
        else el.setAttribute(nome, valor === true ? '' : valor)
    }
    el.append(...filhos.flat().filter(f => f !== undefined && f !== null && f !== false))
    return el
}

export const numero = (n) => Number(n).toLocaleString('pt-BR')
export const plural = (n, um, varios) => `${numero(n)} ${n === 1 ? um : varios}`

/** O nome da folha muda de campo conforme o lote. */
export const nomeDaFolha = (props) => props.identificadorMI ?? props.identificador ?? ''

export const buscaJSON = async (url) => {
    const controle = new AbortController()
    const prazo = setTimeout(() => controle.abort(), PRAZO_REDE)
    try {
        const resposta = await fetch(url, { signal: controle.signal })
        if (!resposta.ok) throw new Error(`HTTP ${resposta.status} ao buscar ${url}`)
        return await resposta.json()
    } finally {
        clearTimeout(prazo)
    }
}

const carregados = new Map()
const scripts = new Map()

/** Baixa e interpreta cada GeoJSON uma vez por visita. A falha não fica guardada. */
export const carregaLote = (nome) => {
    if (!carregados.has(nome)) {
        carregados.set(nome, buscaJSON(`./data/${nome}.geojson`).catch(erro => {
            carregados.delete(nome)
            throw erro
        }))
    }
    return carregados.get(nome)
}

export const carregaScript = (url) => {
    if (!scripts.has(url)) {
        scripts.set(url, new Promise((resolve, reject) => {
            document.head.append(cria('script', {
                src: url,
                onload: () => resolve(),
                onerror: () => { scripts.delete(url); reject(new Error(`falha ao carregar ${url}`)) }
            }))
        }))
    }
    return scripts.get(url)
}

/** Retângulo [oeste, sul, leste, norte] de uma lista de feições. */
export const extensao = (feicoes) => {
    const r = [Infinity, Infinity, -Infinity, -Infinity]
    const percorre = (c) => {
        if (typeof c[0] !== 'number') return c.forEach(percorre)
        r[0] = Math.min(r[0], c[0]); r[1] = Math.min(r[1], c[1])
        r[2] = Math.max(r[2], c[0]); r[3] = Math.max(r[3], c[1])
    }
    for (const f of feicoes) if (f.geometry) percorre(f.geometry.coordinates)
    return r[0] === Infinity ? null : r
}

const semMovimento = () => matchMedia('(prefers-reduced-motion: reduce)').matches
const telaEstreita = () => matchMedia('(max-width: 860px)').matches

/** Aviso não bloqueante, lido pelo leitor de tela. */
export const avisa = (texto, { acao, aoClicar } = {}) => {
    const caixa = document.getElementById('avisos')
    const el = cria('div', { class: 'aviso' }, cria('span', {}, texto),
        acao && cria('button', { type: 'button', class: 'botao-texto', onclick: () => { el.remove(); aoClicar() } }, acao),
        cria('button', { type: 'button', class: 'aviso-fecha', 'aria-label': 'Fechar aviso', onclick: () => el.remove() }, '×'))
    caixa.replaceChildren(el)
    return el
}

/* ---------- catálogo ---------- */

/**
 * Transforma o PROJECTS do js/setup.js numa lista de lotes. O campo `styles` dos
 * formatos antigos é ignorado: o desenho agora é do site, e não do lote.
 * `slideAntigo` reproduz a numeração do carrossel anterior, para os links ?slide=N.
 */
const montaCatalogo = (projetos, grupoPadrao) => {
    const grupos = new Map()
    for (const [id, projeto] of Object.entries(projetos)) {
        const grupo = projeto.group || grupoPadrao
        if (!grupos.has(grupo)) grupos.set(grupo, [])
        grupos.get(grupo).push([id, projeto])
    }
    const lotes = []
    let slide = 2 // 0 era a capa e 1 o sumário
    for (const [grupo, lista] of grupos) {
        slide++ // folha de rosto do grupo
        const vistos = new Set()
        for (const [id, projeto] of lista) {
            if (projeto.subgroup && !vistos.has(projeto.subgroup)) {
                vistos.add(projeto.subgroup)
                slide++
            }
            const usadas = new Set()
            for (const lote of projeto.lotes) {
                let chave = `${id}/${lote.name}`
                for (let n = 2; usadas.has(chave); n++) chave = `${id}/${lote.name}~${n}`
                usadas.add(chave)
                lotes.push({
                    chave, nome: lote.name, projeto: id, grupo, subgrupo: projeto.subgroup || '',
                    titulo: projeto.title, descricaoProjeto: (projeto.description || '').trim(),
                    subtitulo: lote.subtitle || '', descricao: (lote.description || '').trim(),
                    legenda: lote.legend || [], slideAntigo: slide++
                })
            }
        }
    }
    return lotes
}

/* ---------- mapa ---------- */

let mapa = null
let mapaPronto = null
let popup = null
let camadaDePreenchimento = null
let popupDoSite = null

/** Mapa-base com os nomes em português quando houver. Sem rede, fundo liso. */
const obtemEstilo = async () => {
    try {
        const estilo = await buscaJSON(URL_ESTILO)
        for (const camada of estilo.layers) {
            if (camada.type !== 'symbol' || !camada.layout?.['text-field']) continue
            if (!JSON.stringify(camada.layout['text-field']).includes('name')) continue
            // a base do MapTiler traz "Urugúai" com o acento no lugar errado
            camada.layout['text-field'] = ['case', ['==', ['get', 'name:pt'], 'Urugúai'], 'Uruguai',
                ['coalesce', ['get', 'name:pt'], ['get', 'name'], '']]
        }
        return estilo
    } catch (erro) {
        console.error('mapa-base indisponível', erro)
        avisa('O mapa de fundo não carregou. As cartas continuam visíveis.')
        return { version: 8, sources: {}, layers: [{ id: 'fundo', type: 'background', paint: { 'background-color': '#eef1f0' } }] }
    }
}

/**
 * Vista das primeiras folhas. O mapa nasce nela: nascer na vista padrão e voar para as
 * folhas baixa dois níveis de tile do fundo, que é o que mais pesa na abertura.
 */
const vistaDaAbertura = async () => {
    const lote = loteDaRota()
    const folhas = lote && !folhaPendente ? carregaLote(lote.nome) : site.mapaInicial?.().then(inicial => inicial?.dados)
    const dados = await Promise.race([folhas, new Promise(resolve => setTimeout(resolve, ESPERA_DA_VISTA))]).catch(() => null)
    const caixa = dados && extensao(dados.features)
    if (!caixa) return null
    const { clientWidth, clientHeight } = document.getElementById('mapa')
    return {
        bounds: [[caixa[0], caixa[1]], [caixa[2], caixa[3]]],
        fitBoundsOptions: { padding: margem(ladoUtil(clientWidth, clientHeight)), maxZoom: ZOOM_MAXIMO }
    }
}

const iniciaMapa = async (vistaInicial) => {
    const pedidoDaVista = vistaDaAbertura()
    const [estilo] = await Promise.all([obtemEstilo(), carregaScript(URL_MAPLIBRE)])
    const vista = await pedidoDaVista
    const { maplibregl } = window
    mapa = new maplibregl.Map({
        container: 'mapa', style: estilo, ...(vista || vistaInicial),
        attributionControl: false, dragRotate: false, pitchWithRotate: false,
        locale: {
            'NavigationControl.ZoomIn': 'Aproximar', 'NavigationControl.ZoomOut': 'Afastar',
            'AttributionControl.ToggleAttribution': 'Mostrar créditos', 'Popup.Close': 'Fechar', 'Map.Title': 'Mapa'
        }
    })
    mapa.touchZoomRotate.disableRotation()
    mapa.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right')
    mapa.addControl(new maplibregl.AttributionControl({ compact: true }), 'bottom-right')
    // no celular os créditos começam recolhidos: abertos, cobrem o sul do mapa
    if (telaEstreita()) mapa.once('load', () => mapa.getContainer().querySelector('.maplibregl-ctrl-attrib')?.classList.remove('maplibregl-compact-show'))
    mapa.addControl(new maplibregl.ScaleControl({ maxWidth: 110 }), 'bottom-left')
    mapa.on('click', (e) => {
        // entre um lote e outro o desenho antigo ainda está na tela, sem dado por trás
        if (!camadaDePreenchimento || !estado.desenhado) return
        const [feicao, ...outras] = new Set(mapa.queryRenderedFeatures(e.point, { layers: [camadaDePreenchimento] }).map(feicaoOriginal))
        if (feicao) mostraFolha(feicao, { ponto: e.lngLat, enquadra: false, outras })
    })
    mapa.on('mousemove', (e) => {
        if (!camadaDePreenchimento || !estado.desenhado) return
        const sobre = mapa.queryRenderedFeatures(e.point, { layers: [camadaDePreenchimento] }).length
        mapa.getCanvas().style.cursor = sobre ? 'pointer' : ''
    })
    // 'style.load' chega antes de 'load', que espera todos os tiles do fundo
    if (!mapa.isStyleLoaded()) await new Promise(resolve => mapa.once('style.load', resolve))
    document.getElementById('mapa').classList.add('pronto')
    return mapa
}

/** O evento do mapa devolve lista como texto: volta-se sempre à feição em memória. */
const feicaoOriginal = (feicao) => estado.desenhado.dados.features[feicao.properties._i] ?? feicao

const limpaDestaque = () => {
    popup?.remove()
    popup = null
    if (mapa?.getSource('destaque')) mapa.getSource('destaque').setData({ type: 'FeatureCollection', features: [] })
}

const fechaMapa = () => {
    limpaDestaque()
    camadaDePreenchimento = null
    if (!mapa?.getStyle()) return // o estilo ainda não chegou
    for (const camada of mapa.getStyle().layers) if ([FONTE, FONTE_TEXTO].includes(camada.source)) mapa.removeLayer(camada.id)
    for (const fonte of [FONTE, FONTE_TEXTO]) if (mapa.getSource(fonte)) mapa.removeSource(fonte)
}

/** No celular a margem livra os botões de cima e os créditos de baixo. */
const margem = (lado) => telaEstreita() ? { top: 58, right: Math.max(lado, 56), bottom: 44, left: lado } : lado

const ladoUtil = (largura, altura) => Math.round(Math.min(largura, altura) * 0.08)

const enquadra = (caixa, opcoes = {}) => {
    if (!mapa || !caixa) return
    const { clientWidth, clientHeight } = mapa.getContainer()
    mapa.fitBounds([[caixa[0], caixa[1]], [caixa[2], caixa[3]]], {
        padding: margem(ladoUtil(clientWidth, clientHeight)), maxZoom: ZOOM_MAXIMO, duration: semMovimento() ? 0 : 900, ...opcoes
    })
}

/** Um ponto por folha: rótulo tirado do polígono se repete quando a folha cruza a borda do tile. */
const centros = (dados) => ({
    type: 'FeatureCollection',
    features: dados.features.flatMap(f => {
        const c = extensao([f])
        if (!c) return []
        return [{ type: 'Feature', properties: f.properties, geometry: { type: 'Point', coordinates: [(c[0] + c[2]) / 2, (c[1] + c[3]) / 2] } }]
    })
})

/** Troca o lote desenhado. As camadas entram abaixo dos nomes de cidade. */
const desenhaLote = (lote, dados) => {
    fechaMapa()
    dados.features.forEach((f, i) => { f.properties._i = i })
    const camadas = site.camadas(lote, dados)
    estado.desenhado = { lote, dados }
    mapa.addSource(FONTE, { type: 'geojson', data: dados })
    const temFonteDeTexto = Boolean(mapa.getStyle().glyphs)
    const primeiroNome = mapa.getStyle().layers.find(c => c.type === 'symbol')?.id
    for (const camada of camadas) {
        if (camada.type === 'symbol' && !temFonteDeTexto) continue
        const texto = camada.type === 'symbol'
        if (texto && !mapa.getSource(FONTE_TEXTO)) mapa.addSource(FONTE_TEXTO, { type: 'geojson', data: centros(dados) })
        mapa.addLayer({ ...camada, source: texto ? FONTE_TEXTO : FONTE }, texto ? undefined : primeiroNome)
        if (camada.type === 'fill') camadaDePreenchimento = camada.id
    }
    if (!mapa.getSource('destaque')) {
        mapa.addSource('destaque', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } })
        mapa.addLayer({ id: 'destaque-halo', type: 'line', source: 'destaque', paint: { 'line-color': '#ffffff', 'line-width': 8 } })
        mapa.addLayer({ id: 'destaque', type: 'line', source: 'destaque', paint: { 'line-color': '#c2410c', 'line-width': 3.5 } })
    }
    mapa.moveLayer('destaque-halo')
    mapa.moveLayer('destaque')
}

/** Camada de texto com o nome da folha, comum aos dois sites. */
export const camadaDeTexto = (campo, opcoes = {}) => ({
    id: 'lote-texto', type: 'symbol',
    layout: { 'text-field': campo, 'text-font': ['Noto Sans Bold'], 'text-size': 11.5, 'text-padding': 4 },
    paint: { 'text-color': '#12302d', 'text-halo-color': 'rgba(255,255,255,0.9)', 'text-halo-width': 1.4 },
    ...opcoes
})

/** Muda propriedade de pintura do lote aberto sem recriar a camada nem refazer o dado. */
export const pinta = (camada, propriedades) => {
    if (!mapa?.getLayer(camada)) return
    for (const [nome, valor] of Object.entries(propriedades)) mapa.setPaintProperty(camada, nome, valor)
}

/** Troca o texto dos rótulos do lote aberto. */
export const rotula = (campo) => {
    if (mapa?.getLayer('lote-texto')) mapa.setLayoutProperty('lote-texto', 'text-field', campo)
}

/** Desloca o mapa o bastante para o cartão caber inteiro. */
const cabeCartao = () => {
    const r = popup?.getElement()?.getBoundingClientRect()
    if (!r) return
    const m = mapa.getContainer().getBoundingClientRect()
    const base = m.bottom - (telaEstreita() ? 36 : 8)
    const dx = Math.min(0, r.left - m.left - 8) || Math.max(0, r.right - m.right + 8)
    const dy = Math.min(0, r.top - m.top - 8) || Math.max(0, r.bottom - base)
    if (dx || dy) mapa.panBy([dx, dy], { duration: semMovimento() ? 0 : 200 })
}

/** Destaca uma folha e abre o cartão dela, com as `outras` que estão sob o mesmo ponto. */
export const mostraFolha = async (feicao, { ponto, enquadra: aproxima = true, outras = [] } = {}) => {
    const visita = estado.visita
    await mapaPronto
    if (!mapa || visita !== estado.visita) return
    limpaDestaque()
    const caixa = extensao([feicao])
    if (!caixa) return
    mapa.getSource('destaque')?.setData({ type: 'FeatureCollection', features: [feicao] })
    if (aproxima) enquadra(caixa, { padding: Math.min(90, Math.round(mapa.getContainer().clientHeight * 0.18)) })
    const cartao = cria('div', { class: 'cartoes' }, [feicao, ...outras].map(f => popupDoSite(f.properties, estado.desenhado?.lote || estado.lote)))
    // o foco fica onde estava; o conteúdo do cartão vai para a região lida em voz alta
    document.getElementById('anuncio').textContent = [...cartao.querySelectorAll('h3, p, caption, tr')].map(e => e.textContent).join(', ')
    popup = new window.maplibregl.Popup({ maxWidth: '300px', focusAfterOpen: false })
        .setLngLat(ponto || [(caixa[0] + caixa[2]) / 2, (caixa[1] + caixa[3]) / 2])
        .setDOMContent(cartao)
        .addTo(mapa)
    if (mapa.isMoving()) mapa.once('moveend', cabeCartao)
    else cabeCartao()
    // com um cartão aberto a apresentação espera
    clearTimeout(relogio)
    document.body.classList.remove('contando')
    popup.on('close', () => {
        mapa.getSource('destaque')?.setData({ type: 'FeatureCollection', features: [] })
        agendaProximo()
    })
}

/* ---------- painel, rotas e apresentação ---------- */

export const estado = { lotes: [], lote: null, dados: null, desenhado: null, falhou: false, visita: 0, apresentando: false }
let site = null
let relogio = null

export const enderecoDe = (lote) => `#/${lote.chave}`

/** Vai para um lote. `folha` abre já com a folha destacada. */
let folhaPendente = null
export const navega = (lote, { folha, substitui } = {}) => {
    folhaPendente = folha || null
    const destino = lote ? enderecoDe(lote) : '#/'
    // compara pelo lote também: o navegador pode devolver o endereço codificado
    if (location.hash === destino || (lote && loteDaRota() === lote)) return mostraRota()
    if (substitui) location.replace(destino)
    else location.hash = destino
}

const loteDaRota = () => {
    let chave = location.hash.replace(/^#\/?/, '')
    try { chave = decodeURIComponent(chave) } catch { /* endereço malformado cai na página inicial */ }
    return estado.lotes.find(l => l.chave === chave) || null
}

const converteLinkAntigo = () => {
    const parametros = new URLSearchParams(location.search)
    const slide = parseInt(parametros.get('slide'), 10)
    if (Number.isNaN(slide) || location.hash) return
    // folha de rosto do carrossel antigo leva ao primeiro lote depois dela
    const lote = slide < 2 ? null : estado.lotes.find(l => l.slideAntigo >= slide)
    parametros.delete('slide')
    const busca = parametros.toString()
    history.replaceState(null, '', `${location.pathname}${busca ? `?${busca}` : ''}${lote ? enderecoDe(lote) : ''}`)
}

/** Lista das folhas do lote: o caminho por teclado para o que o mapa mostra. */
const listaDeFolhas = (dados) => {
    const quadro = cria('details', { class: 'folhas' }, cria('summary', {}, `Lista das folhas (${numero(dados.features.length)})`))
    quadro.addEventListener('toggle', () => {
        if (!quadro.open || quadro.querySelector('ul')) return
        const ordem = [...dados.features].sort((a, b) =>
            String(nomeDaFolha(a.properties)).localeCompare(String(nomeDaFolha(b.properties)), 'pt-BR', { numeric: true }))
        quadro.append(cria('ul', {}, ordem.map(f => cria('li', {},
            cria('button', { type: 'button', onclick: () => mostraFolha(f) }, nomeDaFolha(f.properties) || 'Sem nome')))))
    })
    return quadro
}

const abasDoProjeto = (lote) => {
    const irmaos = estado.lotes.filter(l => l.projeto === lote.projeto)
    if (irmaos.length < 2 || !irmaos.every(l => /^1:[\d.]+$/.test(l.subtitulo))) return null
    return cria('nav', { class: 'abas', 'aria-label': 'Escala' }, irmaos.map(l =>
        cria('a', { href: enderecoDe(l), 'aria-current': l === lote ? 'page' : undefined }, l.subtitulo)))
}

const cabecalhoDoLote = (lote) => {
    const abas = abasDoProjeto(lote)
    return cria('div', { class: 'lote-cabeca' },
        cria('a', { class: 'volta', href: '#/' }, cria('span', { 'aria-hidden': 'true' }, '←'), ` ${site.nomeDoIndice}`),
        cria('h2', { tabindex: '-1' }, site.tituloDoLote ? site.tituloDoLote(lote) : lote.titulo),
        abas,
        !abas && lote.subtitulo && !site.tituloDoLote && cria('p', { class: 'lote-subtitulo' }, lote.subtitulo))
}

let rolagemDaLista = 0

const mostraRota = async () => {
    const visita = ++estado.visita
    const lote = loteDaRota()
    const conteudo = document.getElementById('conteudo')
    if (!estado.lote) rolagemDaLista = conteudo.scrollTop
    const veioDoTeclado = conteudo.contains(document.activeElement) || document.activeElement?.closest?.('#controles')
    const folha = folhaPendente
    folhaPendente = null
    clearTimeout(relogio)
    document.body.classList.remove('contando')
    estado.falhou = false
    estado.lote = lote
    estado.dados = null
    estado.desenhado = null
    document.getElementById('no-mapa')?.remove()
    document.body.classList.toggle('em-lote', Boolean(lote))
    document.title = lote ? `${site.tituloDoLote ? site.tituloDoLote(lote) : `${lote.titulo} ${lote.subtitulo}`} | ${site.titulo} 1º CGEO` : `${site.titulo} | 1º CGEO`
    atualizaControles()

    if (!lote) {
        apresenta(false) // voltar à página inicial encerra a apresentação
        conteudo.replaceChildren(site.paginaInicial())
        const rolagem = rolagemDaLista
        requestAnimationFrame(() => { if (visita === estado.visita) conteudo.scrollTop = rolagem })
        if (veioDoTeclado) conteudo.focus({ preventScroll: true })
        await mapaPronto
        if (visita !== estado.visita || !mapa) return
        const inicial = await site.mapaInicial?.().catch(erro => { console.error('mapa inicial sem folhas', erro) })
        if (visita !== estado.visita) return
        if (!inicial) {
            fechaMapa()
            mapa.flyTo({ ...site.vistaInicial, duration: semMovimento() ? 0 : 700 })
            return
        }
        desenhaLote(inicial.lote, inicial.dados)
        enquadra(extensao(inicial.dados.features))
        if (inicial.rotulo) {
            document.querySelector('.quadro-mapa').append(cria('a', { id: 'no-mapa', href: enderecoDe(inicial.lote) }, inicial.rotulo))
        }
        return
    }

    const corpo = cria('div', { class: 'lote-corpo', 'aria-busy': 'true' }, cria('p', { class: 'carregando' }, 'Carregando as folhas…'))
    conteudo.replaceChildren(cabecalhoDoLote(lote), corpo)
    conteudo.scrollTop = 0
    if (veioDoTeclado && !estado.apresentando) conteudo.querySelector('h2').focus({ preventScroll: true })

    let dados
    try {
        dados = await carregaLote(lote.nome)
    } catch (erro) {
        console.error(`falha ao carregar ${lote.nome}`, erro)
        if (visita !== estado.visita) return
        estado.falhou = true
        fechaMapa() // senão o lote anterior fica desenhado sob o título deste
        corpo.removeAttribute('aria-busy')
        corpo.replaceChildren(cria('div', { class: 'falha', role: 'alert' },
            cria('p', {}, 'As folhas deste lote não carregaram. Verifique a conexão.'),
            cria('button', { type: 'button', class: 'botao', onclick: mostraRota }, 'Tentar de novo')))
        agendaProximo()
        return
    }
    if (visita !== estado.visita) return
    estado.dados = dados
    corpo.removeAttribute('aria-busy')
    corpo.replaceChildren(...[site.corpoDoLote(lote, dados)].flat().filter(Boolean))
    const descricao = lote.descricao || lote.descricaoProjeto
    if (descricao) corpo.append(cria('p', { class: 'lote-descricao' }, descricao))
    if (dados.features.length <= 1000) corpo.append(listaDeFolhas(dados))

    await mapaPronto
    if (visita !== estado.visita) return
    if (mapa) {
        desenhaLote(lote, dados)
        const alvo = folha && dados.features.find(f => nomeDaFolha(f.properties) === folha)
        if (alvo) mostraFolha(alvo)
        else enquadra(extensao(dados.features))
    }
    agendaProximo()
}

const vizinho = (passo) => {
    const i = estado.lotes.indexOf(estado.lote)
    if (i < 0) return estado.lotes[passo > 0 ? 0 : estado.lotes.length - 1]
    return estado.lotes[(i + passo + estado.lotes.length) % estado.lotes.length]
}

const agendaProximo = () => {
    clearTimeout(relogio)
    document.body.classList.remove('contando')
    if (!estado.apresentando || document.hidden) return
    if (!estado.dados && !estado.falhou) return // ainda carregando: o tempo conta depois de mostrar
    const proximo = vizinho(1)
    carregaLote(proximo.nome).catch(() => {}) // adianta o próximo enquanto este é lido
    void document.body.offsetWidth // reinicia a animação da barra de tempo
    document.body.classList.add('contando')
    // substitui a entrada do histórico: senão uma TV ligada o dia todo o enche
    relogio = setTimeout(() => navega(proximo, { substitui: true }), TEMPO_APRESENTACAO)
}

export const apresenta = (liga) => {
    if (estado.apresentando === liga) return
    estado.apresentando = liga
    document.body.classList.toggle('apresentando', liga)
    atualizaControles()
    if (liga && !estado.lote) return navega(estado.lotes[0])
    agendaProximo()
}

const atualizaControles = () => {
    const botao = document.getElementById('apresentar')
    botao.textContent = estado.apresentando ? 'Pausar apresentação' : 'Apresentar'
    botao.classList.toggle('ligado', estado.apresentando)
    const i = estado.lotes.indexOf(estado.lote)
    document.getElementById('posicao').textContent = i < 0 ? '' : `${i + 1} de ${estado.lotes.length}`
}

const ligaControles = () => {
    document.getElementById('pula').addEventListener('click', () => document.querySelector('#busca input')?.focus())
    document.getElementById('anterior').addEventListener('click', () => navega(vizinho(-1)))
    document.getElementById('proximo').addEventListener('click', () => navega(vizinho(1)))
    document.getElementById('apresentar').addEventListener('click', () => apresenta(!estado.apresentando))
    const ampliar = document.getElementById('ampliar')
    ampliar.addEventListener('click', () => {
        const amplo = document.body.classList.toggle('mapa-amplo')
        ampliar.textContent = amplo ? 'Mostrar painel' : 'Ampliar mapa'
        if (!mapa) return
        mapa.resize()
        if (popup?.isOpen()) cabeCartao()
        else if (estado.desenhado) enquadra(extensao(estado.desenhado.dados.features))
    })
    document.addEventListener('keydown', (e) => {
        if (e.ctrlKey || e.metaKey || e.altKey) return
        if (e.key === 'Escape' && estado.apresentando) return apresenta(false)
        if (e.key === 'Escape' && popup) return limpaDestaque()
        // as setas já têm dono no campo de texto, no controle deslizante e no mapa
        if (e.target.closest?.('input, select, textarea, #mapa, .folhas')) return
        if (e.key === 'ArrowRight' && estado.lote) navega(vizinho(1))
        if (e.key === 'ArrowLeft' && estado.lote) navega(vizinho(-1))
    })
    document.addEventListener('visibilitychange', () => { if (estado.apresentando) agendaProximo() })
    window.addEventListener('hashchange', mostraRota)
}

/**
 * Liga o site. `opcoes`:
 *   titulo, nomeDoIndice, grupoPadrao, projetos (PROJECTS), vistaInicial (INIT_ZOOM)
 *   paginaInicial() -> Node            conteúdo do painel sem lote aberto
 *   corpoDoLote(lote, dados) -> Node[] legenda, filtros e downloads do lote
 *   camadas(lote, dados) -> camadas    a de preenchimento tem type 'fill'; sem `source`
 *   popup(propriedades, lote) -> Node  cartão da folha
 *   tituloDoLote(lote) -> texto        opcional
 *   mapaInicial() -> Promise<{lote, dados, rotulo}>  opcional: folhas da página inicial
 */
export const iniciaSite = (opcoes) => {
    site = opcoes
    popupDoSite = opcoes.popup
    estado.lotes = montaCatalogo(opcoes.projetos, opcoes.grupoPadrao)
    converteLinkAntigo()
    ligaControles()
    mapaPronto = iniciaMapa(opcoes.vistaInicial).catch(erro => {
        console.error('mapa indisponível', erro)
        document.getElementById('mapa').classList.add('pronto')
        avisa('O mapa não abriu neste navegador. As listas do painel continuam disponíveis.')
        return null
    })
    mostraRota()
    if (new URLSearchParams(location.search).has('apresentar')) apresenta(true)
}
