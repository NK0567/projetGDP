import type { LocalizedText } from '../../i18n'

export const DISPATCHING_MESSAGES = {
  densityOutOfRange: {
    fr: 'Densité incorrecte pour {product} : elle doit être comprise entre {min} et {max} (valeur saisie : {value}).',
    en: 'Invalid density for {product}: it must be between {min} and {max} (value entered: {value}).'
  },
  temperatureOutOfRange: {
    fr: 'Température incorrecte : elle doit être comprise entre {min} et {max} °C (valeur saisie : {value}).',
    en: 'Invalid temperature: it must be between {min} and {max} °C (value entered: {value}).'
  },
  volumeOutOfRange: {
    fr: 'Volume incorrect ({label}) : il doit être compris entre {min} et {max} litres (valeur saisie : {value}).',
    en: 'Invalid volume ({label}): it must be between {min} and {max} litres (value entered: {value}).'
  },
  measureNotNumber: {
    fr: "La valeur saisie pour « {label} » n'est pas un nombre.",
    en: 'The value entered for "{label}" is not a number.'
  },
  tourValidated: {
    fr: 'La tournée est validée : elle ne se modifie plus que par les bons.',
    en: 'The tour is validated: it now changes only through its notes.'
  },
  tourNotValidable: {
    fr: 'La tournée ne peut pas être validée : {details}',
    en: 'The tour cannot be validated: {details}'
  },
  tourVehicleIncomplete: {
    fr: 'Le véhicule {plate} a des commandes : choisissez son conducteur et son itinéraire type.',
    en: 'Vehicle {plate} has orders: choose its driver and its route type.'
  },
  tourRequestSpread: {
    fr: 'La commande {no} doit être chargée sur un seul véhicule pour devenir un ordre de transport.',
    en: 'Order {no} must be loaded on one vehicle to become a transport order.'
  },
  tourEmptyPlan: {
    fr: 'Le plan ne contient aucune commande à charger.',
    en: 'The plan holds no order to load.'
  },
  tourNotDispatched: {
    fr: 'La tournée doit être dispatchée avant d’être validée.',
    en: 'The tour must be dispatched before it is validated.'
  },
  tourDepotRequired: {
    fr: 'Choisissez un dépôt de chargement.',
    en: 'Choose a loading depot.'
  },
  tourRequestNotPending: {
    fr: 'La commande {no} n’est plus en attente : elle ne peut pas entrer dans la tournée.',
    en: 'Order {no} is no longer pending: it cannot enter the tour.'
  },
  tourVehicleNoGoods: {
    fr: 'Le véhicule {plate} ne porte pas de marchandise : ajoutez sa remorque.',
    en: 'Vehicle {plate} carries no goods: add its trailer.'
  },
  tourVehicleUnusable: {
    fr: 'Le véhicule {plate} est immobilisé ou hors service : il ne peut pas partir.',
    en: 'Vehicle {plate} is immobilized or out of service: it cannot go out.'
  },
  tourVehicleNotMotorized: {
    fr: '{plate} ne roule pas seul : choisissez son tracteur, puis {plate} comme remorque.',
    en: '{plate} does not drive itself: choose its tractor, then {plate} as trailer.'
  },
  tourVehicleTwice: {
    fr: 'Le véhicule {plate} est déjà dans la tournée.',
    en: 'Vehicle {plate} is already in the tour.'
  },
  bonCancelUnchecked: {
    fr: 'Pour annuler le bon, « Annuler le bon » doit être coché.',
    en: 'To cancel the bon, « Cancel the bon » must be ticked.'
  },
  tourDriverIneligible: {
    fr: 'Le conducteur {driver} ne peut pas conduire aujourd’hui : {reasons}',
    en: 'Driver {driver} cannot drive today: {reasons}'
  },
  tourDriverTwice: {
    fr: 'Le conducteur {driver} est déjà sur un autre camion de la tournée.',
    en: 'Driver {driver} is already on another vehicle of the tour.'
  },
  tourEntryUnknown: {
    fr: 'Une ligne du plan ne correspond à aucun véhicule, compartiment ou commande de la tournée.',
    en: 'A plan entry matches no vehicle, compartment or order of the tour.'
  },
  tourOverRequest: {
    fr: 'La commande {no} est répartie au-delà de sa quantité ({quantity} {unit}).',
    en: 'Order {no} is shared beyond its quantity ({quantity} {unit}).'
  },
  tourCompartmentCustomers: {
    fr: 'Le compartiment {compartment} de {plate} ne peut pas recevoir les produits de deux clients.',
    en: 'Compartment {compartment} of {plate} cannot hold the products of two customers.'
  },
  tourCompartmentVolume: {
    fr: 'Capacité dépassée : le compartiment {compartment} de {plate} reçoit {used} L pour {volume} L.',
    en: 'Capacity exceeded: compartment {compartment} of {plate} gets {used} L for {volume} L.'
  },
  tourCompartmentFamily: {
    fr: 'Règle du compartiment {compartment} de {plate} : il n’accepte pas la catégorie {family}.',
    en: 'Rule of compartment {compartment} of {plate}: it does not take category {family}.'
  },
  tourCompartmentContent: {
    fr: 'Règle du compartiment {compartment} de {plate} : un seul {what} à la fois.',
    en: 'Rule of compartment {compartment} of {plate}: one {what} at a time.'
  },
  tourIncompatible: {
    fr: 'Compatibilité : {productA} et {productB} ne peuvent pas voyager ensemble sur {plate}.',
    en: 'Compatibility: {productA} and {productB} cannot travel together on {plate}.'
  },
  tourEquipment: {
    fr: 'Équipement exigé absent : {point} demande {equipment}, que {plate} n’a pas.',
    en: 'Required equipment missing: {point} needs {equipment}, which {plate} lacks.'
  },
  tourNotFuel: {
    fr: 'La commande {no} ne porte pas que du carburant : elle ne peut pas entrer dans une tournée.',
    en: 'Order {no} does not carry fuel only: it cannot enter a tour.'
  },
  bonRequestInvalid: {
    fr: 'Seule une commande carburant en enlèvement par le client ou en pipeline peut recevoir un bon hors tournée.',
    en: 'Only a fuel order set to pickup by the client or pipeline can get a bon outside a tour.'
  },
  bonExists: {
    fr: 'Cette commande a déjà un bon en cours : {no}. Annulez-le avant d’en créer un autre.',
    en: 'This order already has a bon in progress: {no}. Cancel it before making another.'
  },
  bonQuantity: {
    fr: 'La quantité à enlever doit être positive et ne pas dépasser celle de la commande ({max} L).',
    en: 'The quantity to pick up must be positive and not above the order ({max} L).'
  },
  bonClosed: {
    fr: 'Le bon est déjà confirmé ou annulé : il ne se modifie plus.',
    en: 'The bon is already confirmed or cancelled: it cannot change any more.'
  },
  bonConfirmMissing: {
    fr: 'Pour confirmer, renseignez le n° BSL, le camion, le volume enlevé, le volume à 15°C, la température et la densité.',
    en: 'To confirm, fill in the BSL number, the truck, the picked-up volume, the volume at 15°C, the temperature and the density.'
  },
  bonDensity: {
    fr: 'La densité doit être comprise entre 0,5 et 1,2 et la température entre -20 et 60 °C.',
    en: 'The density must be between 0.5 and 1.2 and the temperature between -20 and 60 °C.'
  },
  requestMixed: {
    fr: 'Une commande ne mélange pas le carburant et les articles classiques : faites deux commandes, le carburant passe par Dispatching.',
    en: 'An order does not mix fuel and classic articles: make two orders, fuel goes through Dispatching.'
  }
} as const satisfies Record<string, LocalizedText>
