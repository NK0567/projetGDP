<script lang="ts" setup>
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { formatDate, formatNumber } from '@/utils/format'
import logo from '@/assets/logo-gdp.png'
import { PRINT_COMPANY, PRINT_FOOTER, PRINT_ROWS } from '../domain/company'
import type { BonPrintApi, PrintDeliveryApi } from '../types/print.types'

/**
 * The bon de livraison PBL et FO (BL) as the guide shows it, one sheet for one order delivered
 * by the bon: client, order, products, loading by compartment, the columns of the delivery to
 * fill in by hand at the client, and the signatures (GU Logistique Livraison, « Impression des
 * bons d'enlèvement et de livraison »).
 */
const props = defineProps<{ bon: BonPrintApi; delivery: PrintDeliveryApi }>()
const { t } = useI18n()
const s = (key: string, params?: Record<string, unknown>) =>
  t(`dispatching.print.sheet.${key}`, params ?? {})

const company = PRINT_COMPANY
const cubic = (litres: number) => formatNumber(litres / 1000, litres % 1000 ? 3 : 0)
const products = computed(() =>
  Array.from(
    { length: Math.max(4, props.delivery.products.length) },
    (_, i) => props.delivery.products[i] ?? null
  )
)
const rows = computed(() =>
  Array.from(
    { length: Math.max(PRINT_ROWS, props.delivery.compartments.length) },
    (_, i) => props.delivery.compartments[i] ?? null
  )
)
const blank = Array.from({ length: 7 })
</script>

<template>
  <section class="bp-page" data-testid="sheet-bl">
    <div class="bp-head">
      <div class="bp-logo"><img :src="logo" :alt="company" /></div>
      <div class="bp-title">{{ s('title.bl') }}</div>
    </div>
    <p class="bp-no">
      {{ s('no.bl') }} <b>{{ bon.no }}</b>
    </p>
    <div class="bp-top">
      <div class="bp-agency">{{ s('agencyBox') }}</div>
      <table class="bp-top-table">
        <colgroup>
          <col style="width: 18mm" />
          <col style="width: 30mm" />
          <col style="width: 24mm" />
          <col />
        </colgroup>
        <thead>
          <tr>
            <th>{{ s('activity') }}</th>
            <th>{{ s('agency') }}</th>
            <th>{{ s('date') }}</th>
            <th style="text-align: left">{{ s('client') }}</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>{{ bon.activity }}</td>
            <td>{{ bon.agency }}</td>
            <td>{{ formatDate(bon.date) }}</td>
            <td class="bp-left" rowspan="2">
              {{ delivery.clientNo }}<br />{{ delivery.clientName }}<br />{{
                delivery.deliveryPoint
              }}
            </td>
          </tr>
          <tr>
            <td colspan="3" style="border: 0; height: 11mm"></td>
          </tr>
        </tbody>
      </table>
    </div>

    <dl class="bp-facts" style="margin-bottom: 0">
      <dt>{{ s('orderNo') }}</dt>
      <dd>{{ delivery.orderNo }}</dd>
      <dt>{{ s('depot') }}</dt>
      <dd>{{ bon.depotNo }} - {{ bon.depotName }}</dd>
      <dt>{{ s('deliveryPlace') }}</dt>
      <dd>{{ delivery.deliveryPoint }}</dd>
    </dl>
    <dl class="bp-facts" style="margin-top: 2mm">
      <dt>{{ s('carrier') }}</dt>
      <dd>{{ bon.carrier }}</dd>
      <dt>{{ s('driver') }}</dt>
      <dd>{{ bon.driverName }}</dd>
      <dt>{{ s('permit') }}</dt>
      <dd>{{ bon.permit }}</dd>
      <dt>{{ s('truck') }}</dt>
      <dd>{{ bon.plate }}</dd>
      <dt>{{ s('mode') }}</dt>
      <dd>{{ bon.deliveryMode }}</dd>
    </dl>

    <table class="bp-table" style="margin-top: 3mm">
      <colgroup>
        <col style="width: 11mm" />
        <col style="width: 13mm" />
        <col style="width: 18mm" />
        <col style="width: 15mm" />
        <col style="width: 15mm" />
        <col style="width: 13mm" />
        <col style="width: 11mm" />
        <col style="width: 10mm" />
        <col style="width: 15mm" />
        <col style="width: 15mm" />
        <col style="width: 20mm" />
        <col style="width: 16mm" />
        <col style="width: 18mm" />
      </colgroup>
      <thead>
        <tr class="bp-h">
          <th colspan="6">{{ s('designation') }}</th>
          <th colspan="3" rowspan="2">{{ s('quantity') }}</th>
          <th colspan="2" rowspan="2">{{ s('conversion') }}</th>
          <th colspan="2" rowspan="2">{{ s('observations') }}</th>
        </tr>
        <tr>
          <th colspan="4" style="height: 4.5mm">{{ s('product') }}</th>
          <th colspan="2">{{ s('code') }}</th>
        </tr>
      </thead>
      <tbody class="bp-open">
        <tr v-for="(row, index) in products" :key="index" style="height: 4mm">
          <td colspan="4" class="bp-l">{{ row?.name.toUpperCase() }}</td>
          <td colspan="2">{{ row?.code }}</td>
          <td colspan="3">{{ row ? cubic(row.litres) : '' }}</td>
          <td colspan="2">{{ row ? formatNumber(row.litres) : '' }}</td>
          <td colspan="2"></td>
        </tr>
      </tbody>
      <thead>
        <tr class="bp-h">
          <th colspan="4" class="bp-b">{{ s('loading') }}</th>
          <th colspan="2" class="bp-b">{{ s('seal') }}</th>
          <th colspan="7" class="bp-b">{{ s('delivery') }}</th>
        </tr>
        <tr class="bp-b">
          <th class="bp-b">{{ s('compNo') }}</th>
          <th class="bp-b">
            {{ s('productCol').charAt(0) + s('productCol').slice(1).toLowerCase() }}
          </th>
          <th class="bp-b">{{ s('volAmbient') }}</th>
          <th class="bp-b">{{ s('creux') }}</th>
          <th class="bp-b">{{ s('vanne') }}</th>
          <th class="bp-b">{{ s('dome') }}</th>
          <th class="bp-b">{{ s('water') }}</th>
          <th class="bp-b">{{ s('temperature') }}</th>
          <th class="bp-b">{{ s('density') }}</th>
          <th class="bp-b">{{ s('creuxObs') }}</th>
          <th class="bp-b">{{ s('volDelivered') }}</th>
          <th class="bp-b">{{ s('difference') }}</th>
          <th class="bp-b">{{ s('clientTank') }}</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="(row, index) in rows" :key="index" style="height: 3.8mm">
          <td>{{ row && row.no ? `C${row.no}` : '' }}</td>
          <td>{{ row?.product }}</td>
          <td>{{ row?.volumeL != null ? formatNumber(row.volumeL) : '' }}</td>
          <td></td>
          <td v-for="(_, cell) in blank" :key="cell"></td>
          <td></td>
          <td></td>
        </tr>
      </tbody>
    </table>

    <div
      style="
        border: 1px solid #000;
        border-top: 0;
        height: 16mm;
        padding: 1mm;
        font-weight: 700;
        font-size: 6pt;
      "
    >
      {{ s('remarks') }}
    </div>

    <table class="bp-sign" style="margin-top: 0">
      <colgroup>
        <col style="width: 85mm" />
        <col style="width: 29mm" />
        <col style="width: 29mm" />
        <col />
      </colgroup>
      <tbody>
        <tr>
          <th rowspan="1">{{ s('theClient') }}</th>
          <th colspan="2">{{ s('forCompany', { company: company.toUpperCase() }) }}</th>
          <th>{{ s('theCarrier') }}</th>
        </tr>
        <tr>
          <td class="bp-cell" rowspan="1">
            <p class="bp-top">{{ s('name') }} {{ delivery.clientName }}</p>
            <p style="top: 5mm">{{ s('dateLabel') }}</p>
            <p class="bp-name">{{ s('arrivalTime') }}</p>
            <p class="bp-day">{{ s('departure') }}</p>
          </td>
          <td class="bp-cell">
            <p class="bp-top">{{ s('preparedBy') }}</p>
            <p class="bp-name">{{ s('name') }} {{ bon.preparedBy }}</p>
            <p class="bp-day">{{ s('dateLabel') }} {{ formatDate(bon.preparedAt) }}</p>
          </td>
          <td class="bp-cell">
            <p class="bp-top">{{ s('authorizedBy') }}</p>
            <p class="bp-name">{{ s('name') }} {{ bon.authorizedBy }}</p>
            <p class="bp-day">{{ s('dateLabel') }} {{ formatDate(bon.authorizedAt) }}</p>
          </td>
          <td class="bp-cell">
            <p class="bp-top">{{ s('name') }}</p>
            <p style="top: 5mm">{{ s('dateLabel') }}</p>
          </td>
        </tr>
      </tbody>
    </table>

    <div class="bp-foot">
      <div v-for="(column, index) in PRINT_FOOTER" :key="index">
        <p v-for="(line, lineIndex) in column" :key="lineIndex">{{ line }}</p>
      </div>
    </div>
  </section>
</template>
