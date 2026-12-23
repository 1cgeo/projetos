// O que é próprio do site de Projetos: andamento por etapa, página inicial e busca
// de folha. O mapa, as rotas e a apresentação estão em js/nucleo.js, e os lotes e
// as etapas em js/setup.js (script clássico, cujas globais o módulo enxerga).
/* global SUBTITLE_STATES, INIT_ZOOM, PROJECTS */

import {
    camadaDeTexto, carregaLote, cria, enderecoDe, estado, extensao, iniciaSite, navega, nomeDaFolha, numero, plural
} from './nucleo.js'

const SITE_DE_PRODUTOS = 'https://1cgeo.github.io/produtos/'
const COR_DESCONHECIDA = '#AAAAAA'
const SEM_ETAPA = 'Etapa não informada'
const MAXIMO_NA_BUSCA = 8

const etapaPorId = new Map(SUBTITLE_STATES.map(e => [e.id, e]))
const etapaPorNome = new Map(SUBTITLE_STATES.map(e => [e.name, e]))
const ULTIMA_ETAPA = etapaPorId.get(5).name // Disseminação

const tituloDoLote = (lote) => lote.subtitulo || lote.titulo
const nomeDaEtapa = (props) => props.situacao || SEM_ETAPA
const corDaEtapa = (nome) => etapaPorNome.get(nome)?.color ?? COR_DESCONHECIDA

/* ---------- contagem por etapa ---------- */

const contaEtapas = (listaDeDados) => {
    const contagem = new Map()
    for (const dados of listaDeDados) {
        for (const { properties } of dados.features) {
            const nome = nomeDaEtapa(properties)
            contagem.set(nome, (contagem.get(nome) || 0) + 1)
        }
    }
    return contagem
}

/** Etapas na ordem da legenda. A que só existe no dado entra no fim, para não sumir em silêncio. */
const etapasEmOrdem = (legenda, contagem) => {
    const previstas = legenda.map(id => etapaPorId.get(Number(id))?.name).filter(Boolean)
    return [...new Set([...previstas, ...contagem.keys()])]
        .map(nome => ({ nome, cor: corDaEtapa(nome), folhas: contagem.get(nome) || 0 }))
}

/** Junta as legendas dos lotes sem perder a ordem de produção de nenhuma. */
const legendaGeral = (lotes) => {
    const ordem = []
    for (const { legenda } of lotes) {
        legenda.forEach((id, i) => {
            if (ordem.includes(id)) return
            const seguinte = legenda.slice(i + 1).find(outro => ordem.includes(outro))
            ordem.splice(seguinte === undefined ? ordem.length : ordem.indexOf(seguinte), 0, id)
        })
    }
    return ordem
}

/* ---------- barra e legenda ---------- */

const chaveDeCor = (cor) => cria('span', { class: 'chave', estilo: { 'background-color': cor }, 'aria-hidden': 'true' })

const barra = (classe = '') => cria('span', { class: `barra carregando-barra ${classe}`, role: 'img', 'aria-label': 'Carregando o andamento' })

const encheBarra = (el, etapas) => {
    const comFolhas = etapas.filter(e => e.folhas)
    el.classList.remove('carregando-barra')
    el.setAttribute('aria-label', comFolhas.length
        ? `Folhas por etapa: ${comFolhas.map(e => `${e.nome}, ${numero(e.folhas)}`).join('; ')}`
        : 'Nenhuma folha')
    el.replaceChildren(...comFolhas.map(e => cria('span', {
        title: `${e.nome}: ${numero(e.folhas)}`, estilo: { 'flex-grow': e.folhas, 'background-color': e.cor }
    })))
}

const itensDaLegenda = (etapas, carregando = false) => etapas.map(e =>
    cria('li', { class: !carregando && !e.folhas ? 'vazio' : undefined },
        chaveDeCor(e.cor), cria('span', {}, e.nome),
        cria('span', { class: 'valor' }, carregando ? '…' : numero(e.folhas))))

/* ---------- página inicial ---------- */

const linhaDoLote = (lote) => {
    const minibarra = barra('barra-mini')
    const texto = cria('span', { class: 'linha-valor' }, '…')
    const el = cria('li', {}, cria('a', { class: 'linha-lote', href: enderecoDe(lote) },
        cria('span', { class: 'linha-nome' }, tituloDoLote(lote)), minibarra, texto))
    return {
        el,
        mostra: (dados) => {
            const contagem = contaEtapas([dados])
            el.classList.remove('falhou')
            encheBarra(minibarra, etapasEmOrdem(lote.legenda, contagem))
            texto.textContent = `${numero(contagem.get(ULTIMA_ETAPA) || 0)} de ${numero(dados.features.length)} em disseminação`
        },
        falha: () => {
            el.classList.add('falhou')
            minibarra.setAttribute('aria-label', 'Andamento indisponível')
            texto.textContent = 'não carregou'
        }
    }
}

const listaDeLotes = (linhas) => {
    const projetos = new Map()
    estado.lotes.forEach((lote, i) => {
        if (!projetos.has(lote.projeto)) projetos.set(lote.projeto, { lote, itens: [] })
        projetos.get(lote.projeto).itens.push(linhas[i].el)
    })
    return [...projetos.values()].map(({ lote, itens }) => cria('section', { class: 'projeto' },
        cria('h3', {}, lote.titulo),
        lote.descricaoProjeto && cria('p', {}, lote.descricaoProjeto),
        cria('ul', { class: 'linhas' }, itens)))
}

const paginaInicial = () => {
    const { lotes } = estado
    const legenda = legendaGeral(lotes)
    const linhas = lotes.map(linhaDoLote)
    const total = cria('p', { class: 'total' }, cria('strong', {}, '…'), ' folhas em disseminação')
    const barraGeral = barra()
    const lista = cria('ul', { class: 'legenda' }, itensDaLegenda(etapasEmOrdem(legenda, new Map()), true))
    const nota = cria('p', { class: 'nota' })
    const geral = cria('section', { class: 'geral', 'aria-busy': 'true' },
        cria('h2', {}, 'Andamento da produção'),
        total, barraGeral, lista, nota)

    const carrega = async () => {
        geral.setAttribute('aria-busy', 'true')
        nota.replaceChildren(`Soma das folhas de ${plural(lotes.length, 'lote', 'lotes')}. A disseminação é a última etapa. No mapa, onde há folhas sobrepostas, aparece a menos avançada.`)
        const recebidos = (await Promise.all(lotes.map(async (lote, i) => {
            try {
                const dados = await carregaLote(lote.nome)
                linhas[i].mostra(dados)
                return dados
            } catch (erro) {
                console.error(`falha ao carregar ${lote.nome}`, erro)
                linhas[i].falha()
                return null
            }
        }))).filter(Boolean)

        geral.removeAttribute('aria-busy')
        const faltam = lotes.length - recebidos.length
        if (faltam) {
            nota.replaceChildren(
                recebidos.length
                    ? `Total parcial: ${faltam === 1 ? '1 lote não carregou' : `${numero(faltam)} lotes não carregaram`}, de ${numero(lotes.length)}. `
                    : 'Os lotes não carregaram. Verifique a conexão. ',
                cria('button', { type: 'button', class: 'botao-texto', onclick: () => navega(null) }, 'Tentar de novo'))
        }
        if (!recebidos.length) {
            total.replaceChildren(cria('strong', {}, 'Sem dados'))
            barraGeral.setAttribute('aria-label', 'Andamento indisponível')
            return
        }
        const contagem = contaEtapas(recebidos)
        const etapas = etapasEmOrdem(legenda, contagem)
        const folhas = etapas.reduce((soma, e) => soma + e.folhas, 0)
        total.replaceChildren(cria('strong', {}, `${numero(contagem.get(ULTIMA_ETAPA) || 0)} de ${numero(folhas)}`), ' folhas em disseminação')
        encheBarra(barraGeral, etapas)
        lista.replaceChildren(...itensDaLegenda(etapas))
    }
    carrega()
    return cria('div', { class: 'inicio' }, geral, listaDeLotes(linhas))
}

/**
 * A página inicial mostra as folhas de todos os lotes. Há lotes sobre a mesma área, e a
 * etapa menos avançada fica por cima e opaca: senão o que está pronto esconderia o que falta.
 */
const mapaInicial = async () => {
    const respostas = await Promise.allSettled(estado.lotes.map(l => carregaLote(l.nome)))
    const largura = (f) => { const c = extensao([f]); return c ? c[2] - c[0] : 0 }
    const features = respostas.flatMap((r, i) => r.status === 'rejected' ? [] : r.value.features
        .map(f => ({ ...f, properties: { ...f.properties, _lote: estado.lotes[i].chave } })))
    const legenda = legendaGeral(estado.lotes)
    const avanco = new Map(etapasEmOrdem(legenda, new Map()).map((e, i) => [e.nome, i]))
    const etapa = (f) => avanco.get(nomeDaEtapa(f.properties)) ?? -1 // etapa fora da legenda não se esconde
    features.sort((a, b) => etapa(b) - etapa(a) || largura(b) - largura(a))
    if (!features.length) return null
    return { lote: { legenda, opaco: true }, dados: { type: 'FeatureCollection', features } }
}

/* ---------- lote ---------- */

const corpoDoLote = (lote, dados) => {
    const contagem = contaEtapas([dados])
    const etapas = etapasEmOrdem(lote.legenda, contagem)
    const barraDoLote = barra()
    encheBarra(barraDoLote, etapas)
    return [
        cria('section', { class: 'andamento', 'aria-label': 'Andamento do lote' },
            cria('p', { class: 'total' },
                cria('strong', {}, `${numero(contagem.get(ULTIMA_ETAPA) || 0)} de ${numero(dados.features.length)}`),
                dados.features.length === 1 ? ' folha em disseminação' : ' folhas em disseminação'),
            barraDoLote,
            cria('ul', { class: 'legenda' }, itensDaLegenda(etapas))),
        cria('p', { class: 'nota so-consulta' }, 'Escolha uma folha no mapa ou na lista para ver a etapa em que ela está.')
    ]
}

/** Zoom em que o nome cabe na largura de todas as folhas do lote (letra de 11,5 px, cerca de 7 px por caractere). */
const zoomDoRotulo = (dados) => {
    let zoom = 0
    for (const feicao of dados.features) {
        const caixa = extensao([feicao])
        const nome = String(feicao.properties.identificador ?? '')
        if (!caixa || !nome) continue
        const pixels = nome.length * 7 + 10
        zoom = Math.max(zoom, Math.log2(pixels * 360 / (512 * (caixa[2] - caixa[0]))))
    }
    return Math.min(zoom, 22)
}

const camadas = (lote, dados) => {
    const cores = etapasEmOrdem(lote.legenda, contaEtapas([dados])).flatMap(e => [e.nome, e.cor])
    return [
        {
            id: 'lote-preenchimento', type: 'fill',
            paint: {
                // `match` sem nenhum par é erro no MapLibre
                'fill-color': cores.length ? ['match', ['to-string', ['get', 'situacao']], ...cores, COR_DESCONHECIDA] : COR_DESCONHECIDA,
                'fill-opacity': lote.opaco ? 1 : 0.85
            }
        },
        {
            id: 'lote-contorno', type: 'line',
            paint: { 'line-color': '#12302d', 'line-width': ['interpolate', ['linear'], ['zoom'], 5, 1, 8, 1.2, 11, 2] }
        },
        camadaDeTexto(['to-string', ['get', 'identificador']], { minzoom: zoomDoRotulo(dados) })
    ]
}

const popup = (props, lote) => {
    const etapa = nomeDaEtapa(props)
    return cria('div', { class: 'cartao' },
        cria('h3', {}, nomeDaFolha(props) || 'Folha sem nome'),
        cria('p', { class: 'cartao-etapa' }, chaveDeCor(corDaEtapa(etapa)), etapa),
        cria('p', {}, tituloDoLote(estado.lotes.find(l => l.chave === props._lote) || lote)))
}

/* ---------- busca de folha ---------- */

const normaliza = (texto) => String(texto).replace(/[\s.-]+/g, '').toLowerCase()

const montaBusca = () => {
    let indice = null
    let faltam = 0
    let carga = null
    let achados = []
    let ativo = -1

    const campo = cria('input', {
        id: 'campo-busca', type: 'text', role: 'combobox', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false',
        enterkeyhint: 'search', placeholder: 'Buscar folha, como 2965-2-NE',
        'aria-autocomplete': 'list', 'aria-expanded': 'false', 'aria-controls': 'lista-busca'
    })
    const lista = cria('ul', { id: 'lista-busca', class: 'busca-lista', role: 'listbox', 'aria-label': 'Folhas encontradas', hidden: true })
    const recado = cria('div', { class: 'busca-lista busca-nada', hidden: true })
    const anuncio = cria('p', { class: 'so-leitor', role: 'status' })
    const quadro = document.getElementById('busca')
    quadro.append(cria('label', { class: 'so-leitor', for: 'campo-busca' }, 'Buscar folha pelo identificador'), campo, lista, recado, anuncio)

    const marca = (posicao) => {
        ativo = posicao
        ;[...lista.children].forEach((li, i) => li.setAttribute('aria-selected', String(i === ativo)))
        if (ativo < 0) return campo.removeAttribute('aria-activedescendant')
        campo.setAttribute('aria-activedescendant', lista.children[ativo].id)
        lista.children[ativo].scrollIntoView({ block: 'nearest' })
    }

    const fecha = () => {
        marca(-1)
        lista.hidden = recado.hidden = true
        campo.setAttribute('aria-expanded', 'false')
        anuncio.textContent = ''
    }

    const escolhe = ({ lote, nome }) => {
        campo.value = ''
        achados = []
        fecha()
        navega(lote, { folha: nome })
    }

    const mostraRecado = (texto, ...resto) => {
        achados = []
        fecha()
        recado.replaceChildren(texto, ...resto)
        recado.hidden = false
        anuncio.textContent = texto
    }

    const procura = () => {
        const termo = normaliza(campo.value)
        if (!termo) { achados = []; return fecha() }
        if (!indice) return mostraRecado('Carregando as folhas…')

        const grupos = [[], [], []] // exato, começa com, contém
        for (const folha of indice) {
            const posicao = folha.chave.indexOf(termo)
            if (posicao < 0) continue
            grupos[folha.chave === termo ? 0 : posicao === 0 ? 1 : 2].push(folha)
        }
        const todos = grupos.flat()
        if (!todos.length) {
            const digitado = campo.value.trim()
            return mostraRecado(faltam
                ? `A folha “${digitado}” não aparece nos lotes que carregaram. ${plural(faltam, 'lote ficou', 'lotes ficaram')} de fora. `
                : `A folha “${digitado}” não está na produção em andamento. `,
            cria('a', { href: SITE_DE_PRODUTOS }, 'Procurar no site de Produtos'))
        }

        achados = todos.slice(0, MAXIMO_NA_BUSCA)
        recado.hidden = true
        lista.replaceChildren(...achados.map((folha, i) => cria('li', {
            id: `achado-${i}`, role: 'option', 'aria-selected': 'false', onclick: () => escolhe(folha)
        },
        cria('strong', {}, folha.nome),
        cria('span', { class: 'achado-lote' }, tituloDoLote(folha.lote)),
        cria('span', { class: 'lado' }, chaveDeCor(corDaEtapa(folha.etapa)), folha.etapa))))
        lista.hidden = false
        campo.setAttribute('aria-expanded', 'true')
        marca(-1)
        anuncio.textContent = plural(todos.length, 'folha encontrada', 'folhas encontradas') +
            (todos.length > achados.length ? `, mostrando as ${achados.length} primeiras` : '')
    }

    /** Lê todos os lotes no primeiro uso, e de novo se algum tiver falhado. */
    const carregaIndice = () => {
        if (carga || (indice && !faltam)) return
        carga = Promise.allSettled(estado.lotes.map(l => carregaLote(l.nome))).then(respostas => {
            faltam = respostas.filter(r => r.status === 'rejected').length
            indice = respostas.flatMap((r, i) => r.status === 'rejected' ? [] : r.value.features
                .filter(f => nomeDaFolha(f.properties))
                .map(({ properties }) => ({
                    lote: estado.lotes[i], nome: nomeDaFolha(properties), chave: normaliza(nomeDaFolha(properties)), etapa: nomeDaEtapa(properties)
                }))).sort((a, b) => a.chave.localeCompare(b.chave, 'pt-BR', { numeric: true }))
            carga = null
            // não refaz a lista de quem já está andando nela
            if (document.activeElement === campo && ativo < 0) procura()
        })
    }

    campo.addEventListener('focus', () => { carregaIndice(); procura() })
    campo.addEventListener('input', () => { carregaIndice(); procura() })
    campo.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') {
            if (lista.hidden && recado.hidden) campo.value = ''
            return fecha()
        }
        if (e.key === 'Enter' && !lista.hidden) {
            e.preventDefault()
            return escolhe(achados[Math.max(ativo, 0)])
        }
        if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
        e.preventDefault()
        if (lista.hidden) procura()
        if (lista.hidden) return
        const passo = e.key === 'ArrowDown' ? 1 : -1
        marca(ativo < 0 ? (passo > 0 ? 0 : achados.length - 1) : (ativo + passo + achados.length) % achados.length)
    })
    // sem isto o clique tira o foco do campo, e a opção ou o link some antes de receber o clique
    for (const el of [lista, recado]) el.addEventListener('mousedown', (e) => e.preventDefault())
    quadro.addEventListener('focusout', (e) => { if (!quadro.contains(e.relatedTarget)) fecha() })
}

/* ---------- início ---------- */

iniciaSite({
    titulo: 'Projetos',
    nomeDoIndice: 'Todos os lotes',
    grupoPadrao: 'Em execução',
    projetos: Object.fromEntries(Object.entries(PROJECTS).filter(([, projeto]) => !projeto.executed)),
    vistaInicial: INIT_ZOOM,
    paginaInicial, corpoDoLote, camadas, popup, tituloDoLote, mapaInicial
})
montaBusca()
