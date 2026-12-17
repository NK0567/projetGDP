import type { LocalizedText } from '../../i18n'

export const DISPATCHING_MESSAGES = {
  densityOutOfRange: {
    fr: 'Densité de {product} hors plage. Saisissez entre {min} et {max}.',
    en: 'Density of {product} out of range. Enter between {min} and {max}.'
  },
  temperatureOutOfRange: {
    fr: 'Température hors plage. Saisissez entre {min} et {max} °C.',
    en: 'Temperature out of range. Enter between {min} and {max} °C.'
  },
  volumeOutOfRange: {
    fr: 'Volume hors plage ({label}). Saisissez entre {min} et {max} L.',
    en: 'Volume out of range ({label}). Enter between {min} and {max} L.'
  },
  measureNotNumber: {
    fr: '« {label} » : saisissez un nombre.',
    en: '"{label}": enter a number.'
  },
  tourValidated: {
    fr: 'Tournée validée. Passez par les bons pour la modifier.',
    en: 'Tour validated. Use the notes to change it.'
  },
  tourDispatchedLocked: {
    fr: 'Tournée dispatchée. Cliquez sur « Rouvrir » pour la modifier.',
    en: 'Tour dispatched. Click "Reopen" to change it.'
  },
  tourVehicleTaken: {
    fr: '{plate} est déjà dans une tournée en cours.',
    en: '{plate} is already in a tour in progress.'
  },
  tourDriverTaken: {
    fr: '{driver} est déjà dans une tournée en cours.',
    en: '{driver} is already in a tour in progress.'
  },
  tourNotReviewable: {
    fr: 'Seule une tournée dispatchée peut être revue.',
    en: 'Only a dispatched tour can be reviewed.'
  },
  tourNotValidable: {
    fr: 'Validation impossible. {details}',
    en: 'Cannot validate. {details}'
  },
  tourVehicleIncomplete: {
    fr: '{plate} : choisissez le conducteur et l’itinéraire type.',
    en: '{plate}: choose the driver and the route type.'
  },
  tourRequestSpread: {
    fr: 'Commande {no} : chargez-la sur un seul véhicule.',
    en: 'Order {no}: load it on a single vehicle.'
  },
  tourEmptyPlan: {
    fr: 'Plan vide. Répartissez au moins une commande.',
    en: 'Empty plan. Spread at least one order.'
  },
  tourNotDispatched: {
    fr: 'Dispatchez la tournée avant de la valider.',
    en: 'Dispatch the tour before validating it.'
  },
  tourDepotRequired: {
    fr: 'Choisissez un dépôt de chargement.',
    en: 'Choose a loading depot.'
  },
  tourRequestNotPending: {
    fr: 'Commande {no} indisponible. Retirez-la de la tournée.',
    en: 'Order {no} unavailable. Remove it from the tour.'
  },
  tourVehicleNoGoods: {
    fr: '{plate} ne porte pas de marchandise. Ajoutez sa remorque.',
    en: '{plate} carries no goods. Add its trailer.'
  },
  tourVehicleUnusable: {
    fr: '{plate} est immobilisé. Choisissez un autre véhicule.',
    en: '{plate} is immobilized. Choose another vehicle.'
  },
  tourVehicleNotMotorized: {
    fr: '{plate} n’est pas un tracteur. Choisissez un tracteur, puis {plate} en remorque.',
    en: '{plate} is not a tractor. Choose a tractor, then {plate} as trailer.'
  },
  tourVehicleTwice: {
    fr: '{plate} est déjà dans la tournée. Choisissez un autre véhicule.',
    en: '{plate} is already in the tour. Choose another vehicle.'
  },
  bonCancelUnchecked: {
    fr: 'Cochez « Annuler le bon » pour continuer.',
    en: 'Tick "Cancel the bon" to continue.'
  },
  tourDriverIneligible: {
    fr: '{driver} ne peut pas conduire : {reasons}. Choisissez un autre conducteur.',
    en: '{driver} cannot drive: {reasons}. Choose another driver.'
  },
  tourDriverTwice: {
    fr: '{driver} est déjà sur un autre camion. Choisissez un autre conducteur.',
    en: '{driver} is already on another truck. Choose another driver.'
  },
  tourEntryUnknown: {
    fr: 'Ligne du plan inconnue. Initialisez, puis répartissez à nouveau.',
    en: 'Unknown plan line. Reset, then spread again.'
  },
  tourOverRequest: {
    fr: 'Commande {no} répartie au-delà de {quantity} {unit}. Réduisez la quantité.',
    en: 'Order {no} spread beyond {quantity} {unit}. Reduce the quantity.'
  },
  tourCompartmentCustomers: {
    fr: '{plate}, compartiment {compartment} : un seul client. Choisissez un autre compartiment.',
    en: '{plate}, compartment {compartment}: one customer only. Choose another compartment.'
  },
  tourCompartmentVolume: {
    fr: '{plate}, compartiment {compartment} : {used} L pour {volume} L. Réduisez la quantité.',
    en: '{plate}, compartment {compartment}: {used} L for {volume} L. Reduce the quantity.'
  },
  tourCompartmentFamily: {
    fr: '{plate}, compartiment {compartment} : catégorie {family} refusée. Choisissez un autre compartiment.',
    en: '{plate}, compartment {compartment}: category {family} refused. Choose another compartment.'
  },
  tourCompartmentContent: {
    fr: '{plate}, compartiment {compartment} : un seul {what}. Choisissez un autre compartiment.',
    en: '{plate}, compartment {compartment}: one {what} only. Choose another compartment.'
  },
  tourEquipment: {
    fr: '{point} exige {equipment}, absent de {plate}. Choisissez un autre véhicule.',
    en: '{point} requires {equipment}, missing on {plate}. Choose another vehicle.'
  },
  tourNotFuel: {
    fr: 'Commande {no} non carburant. Retirez-la de la tournée.',
    en: 'Order {no} is not fuel. Remove it from the tour.'
  },
  bonRequestInvalid: {
    fr: 'Bon hors tournée impossible. Choisissez une commande en enlèvement client ou pipeline.',
    en: 'No bon outside a tour. Choose a pickup or pipeline order.'
  },
  bonExists: {
    fr: 'Bon {no} déjà en cours. Annulez-le d’abord.',
    en: 'Bon {no} already in progress. Cancel it first.'
  },
  bonQuantity: {
    fr: 'Quantité invalide. Saisissez entre 1 et {max} L.',
    en: 'Invalid quantity. Enter between 1 and {max} L.'
  },
  bonClosed: {
    fr: 'Bon déjà confirmé ou annulé. Actualisez la fiche.',
    en: 'Bon already confirmed or cancelled. Refresh the card.'
  },
  bonConfirmMissing: {
    fr: 'Renseignez le BSL, le camion, les volumes, la température et la densité.',
    en: 'Fill in the BSL, the truck, the volumes, the temperature and the density.'
  },
  bonDensity: {
    fr: 'Densité entre 0,5 et 1,2 et température entre -20 et 60 °C.',
    en: 'Density between 0.5 and 1.2 and temperature between -20 and 60 °C.'
  },
  requestMixed: {
    fr: 'Carburant et articles classiques : faites deux commandes.',
    en: 'Fuel and classic articles: make two orders.'
  }
} as const satisfies Record<string, LocalizedText>
