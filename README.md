# Projetos do 1º CGEO

Site público com o andamento da produção cartográfica do 1º Centro de Geoinformação, folha a folha. Cada folha aparece no mapa com a cor da etapa em que está.

https://1cgeo.github.io/projetos/

O site é estático, sem build e sem framework, e o GitHub Pages publica a branch `main`. As cartas já prontas ficam no site irmão, o de [Produtos](https://1cgeo.github.io/produtos/).

## Atualizar os dados

1. Exporte do SAP os dados do site de acompanhamento: um `dados.json` com projetos e lotes, e um GeoJSON por lote.
2. Copie cada GeoJSON para `data/`. O nome do arquivo tem de ser o `name` do lote no `js/setup.js`.
3. Lote novo, retirado ou renomeado: edite `PROJECTS` no `js/setup.js`.
4. Confira no navegador e publique na `main`.

Cada feição do GeoJSON precisa de `identificador` (o nome da folha) e `situacao` (o nome da etapa, igual ao de `SUBTITLE_STATES`). Folha que ainda não começou vem como `Previsto`.

Todo número do site sai dos GeoJSON. O texto de `description` é livre e ninguém o confere: se ele citar quantidade de cartas, atualize junto.

Para ver o site na máquina, sirva a pasta por HTTP, porque módulo JavaScript não abre por `file://`:

```
python -m http.server 8000
```

## O contrato do `js/setup.js`

- `SUBTITLE_STATES`: espelha `dominio.tipo_fase` do SAP. Os ids, os nomes e as cores têm de ser os de lá.
- `INIT_ZOOM`: centro e zoom da página inicial.
- `PROJECTS`: um objeto por projeto, e a chave dele entra no endereço da página.

```js
'pit-dsg-2025': {
    title: 'Produção de Geoinformação',
    executed: false,              // true tira o projeto do site
    description: 'Texto do projeto.',
    lotes: [
        {
            name: 'ct_25k',       // data/ct_25k.geojson
            subtitle: 'Cartas Topográficas 1:25.000',
            description: 'Texto do lote.',
            legend: [0, 11, 1, 3, 4, 5]   // ids de SUBTITLE_STATES, na ordem de produção
        }
    ]
}
```

O campo `styles` dos lotes antigos não é mais usado. Um lote colado com ele continua funcionando.

Etapa que exista no GeoJSON e falte no `legend` aparece no fim da legenda, com a cor de `SUBTITLE_STATES`, ou em cinza se for desconhecida.

## Arquivos

- `js/main.js` e `css/site.css`: o que é próprio deste site (página inicial, andamento, busca de folha).
- `js/nucleo.js` e `css/nucleo.css`: mapa, rotas, painel e apresentação. São cópia idêntica dos arquivos do repositório [produtos](https://github.com/1cgeo/produtos): mudou num, copie no outro.
- `vendor/`: o MapLibre GL JS, servido daqui.

## Endereços

- `#/pit-dsg-2025/ct_25k` abre um lote, na forma `#/projeto/lote`.
- `?apresentar` abre já em modo apresentação, que percorre os lotes sozinho. A tecla Esc sai dele.
- `?slide=N`, dos links do site antigo, leva ao lote correspondente.
