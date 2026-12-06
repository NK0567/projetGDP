<script lang="ts" setup>
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { formatDate, formatNumber } from '@/utils/format'
import logo from '@/assets/logo-gdp.png'
import { PRINT_COMPANY, PRINT_FOOTER, PRINT_ROWS } from '../domain/company'
import type { BonPrintApi } from '../types/print.types'

/**
 * The bon d'enlèvement (BE) as the guide shows it: the header with the number of the bon, the
 * products and their volume, the compartments with the product of each, the truck and the
 * driver, the signatures and the total of each fuel (GU Logistique Livraison, « Impression des
 * bons d'enlèvement et de livraison »).
 */
const props = defineProps<{ bon: BonPrintApi }>()
const { t } = useI18n()
const s = (key: string, params?: Record<string, unknown>) =>
  t(`dispatching.print.sheet.${key}`, params ?? {})

const rows = computed(() =>
  Array.from(
    { length: Math.max(PRINT_ROWS, props.bon.products.length, props.bon.compartments.length) },
    (_, i) => ({
      product: props.bon.products[i] ?? null,
      compartment: props.bon.compartments[i] ?? null
    })
  )
)
const company = PRINT_COMPANY
</script>

<template>
  <section class="bp-page" data-testid="sheet-be">
    <div class="bp-head">
      <div class="bp-logo"><img :src="logo" :alt="company" /></div>
      <div class="bp-title">{{ s('title.be') }}</div>
    </div>
    <p class="bp-no">
      {{ s('no.be') }} <b>{{ bon.no }}</b>
    </p>
    <div class="bp-top">
      <div class="bp-agency">{{ s('agencyBox') }}</div>
      <div style="flex: 1">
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
              <th>{{ s('depot') }}</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>{{ bon.activity }}</td>
              <td>{{ bon.agency }}</td>
              <td>{{ formatDate(bon.date) }}</td>
              <td class="bp-left" rowspan="2">{{ bon.depotNo }}<br /><br />{{ bon.depotName }}</td>
            </tr>
            <tr>
              <td
                colspan="3"
                style="border: 0; height: 11mm; font-size: 5.5pt; vertical-align: top"
              >
                <template v-if="bon.validUntil">
                  {{ s('validUntil', { date: formatDate(bon.validUntil) }) }}
                </template>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>

    <dl class="bp-facts">
      <dt>{{ s('destination') }}</dt>
      <dd>{{ bon.destination }}</dd>
      <dt>{{ s('vessel') }}</dt>
      <dd>{{ bon.vesselName }}</dd>
      <dt>{{ s('rd') }}</dt>
      <dd>{{ bon.customsRegime }}</dd>
      <dt>{{ s('mode') }}</dt>
      <dd>{{ bon.deliveryMode }}</dd>
    </dl>

    <table class="bp-table">
      <colgroup>
        <col style="width: 48mm" />
        <col style="width: 24mm" />
        <col style="width: 22mm" />
        <col style="width: 13mm" />
        <col style="width: 22mm" />
        <col style="width: 16mm" />
        <col />
      </colgroup>
      <thead>
        <tr class="bp-h">
          <th colspan="2">{{ s('designation') }}</th>
          <th rowspan="2">{{ s('volume') }}</th>
          <th colspan="2" rowspan="2">{{ s('compartment') }}</th>
          <th rowspan="2">{{ s('productCol') }}</th>
          <th rowspan="2">{{ s('observations') }}</th>
        </tr>
        <tr>
          <th style="height: 4.5mm">{{ s('product') }}</th>
          <th>{{ s('code') }}</th>
        </tr>
      </thead>
      <tbody class="bp-open">
        <tr v-for="(row, index) in rows" :key="index">
          <td class="bp-l">{{ row.product?.name.toUpperCase() }}</td>
          <td>{{ row.product?.code }}</td>
          <td>{{ row.product ? formatNumber(row.product.litres) : '' }}</td>
          <td class="bp-line">
            {{
              row.compartment && row.compartment.no
                ? s('compartmentNo', { no: row.compartment.no })
                : ''
            }}
          </td>
          <td class="bp-line bp-r">
            {{ row.compartment?.volumeL != null ? formatNumber(row.compartment.volumeL) : '' }} L
          </td>
          <td>{{ row.compartment?.product }}</td>
          <td></td>
        </tr>
      </tbody>
    </table>

    <div class="bp-box bp-carrier">
      <dl class="bp-facts">
        <dt>{{ s('carrier') }}</dt>
        <dd>{{ bon.carrier }}</dd>
        <dt>{{ s('driver') }}</dt>
        <dd>{{ bon.driverName }}</dd>
        <dt>{{ s('permit') }}</dt>
        <dd>{{ bon.permit }}</dd>
        <dt>{{ s('truck') }}</dt>
        <dd>{{ bon.plate }}</dd>
      </dl>
    </div>

    <table class="bp-sign">
      <colgroup>
        <col style="width: 25%" />
        <col style="width: 25%" />
        <col style="width: 25%" />
        <col style="width: 25%" />
      </colgroup>
      <tbody>
        <tr>
          <th colspan="2">{{ s('forCompany', { company: company.toUpperCase() }) }}</th>
          <th colspan="2">{{ s('forLogistics') }}</th>
        </tr>
        <tr>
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
            <p class="bp-top">{{ s('loader') }}</p>
            <p class="bp-name">{{ s('name') }}</p>
            <p class="bp-day">{{ s('dateLabel') }}</p>
          </td>
          <td class="bp-cell">
            <p class="bp-top">{{ s('depotControl') }}</p>
            <p class="bp-name">{{ s('name') }}</p>
            <p class="bp-day">{{ s('dateLabel') }}</p>
          </td>
        </tr>
        <tr>
          <td colspan="2" rowspan="2" class="bp-totals">
            <p
              v-for="(total, index) in bon.totals"
              :key="total.name"
              :style="{ top: `${1 + index * 7}mm` }"
            >
              <span>{{ s('total', { product: total.name.toUpperCase() }) }}</span>
              <span>{{ formatNumber(total.litres) }}</span>
            </p>
          </td>
          <th colspan="2" class="bp-signhead">{{ s('forCarrier') }}</th>
        </tr>
        <tr>
          <td class="bp-cell">
            <p class="bp-name">{{ s('name') }}</p>
            <p class="bp-day">{{ s('dateLabel') }}</p>
          </td>
          <td class="bp-cell">
            <p class="bp-top">{{ s('arrival') }}</p>
            <p class="bp-day">{{ s('departure') }}</p>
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
