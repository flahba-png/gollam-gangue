import {
  Home, Plus, Package, BookOpen, MoreHorizontal, ArrowLeftRight, History,
  Truck, ClipboardList, Wallet, Tag, FileText, MessageCircle, Users, Lock,
  ClipboardCheck, TrendingUp, Eye, Crown, Settings, PackagePlus, PackageMinus,
  Search, Save, Scale, Calendar, Clock, Coins, Cloud, AlertTriangle, X,
  Trash2, Pencil, Megaphone, Camera, Printer, Phone, ShoppingCart, MessageSquare,
  Store, Mail, KeyRound, EyeOff, RotateCcw, HelpCircle, Palette, Moon, Sun,
  Globe, Banknote, LogOut, ChevronRight, ShieldAlert, ShieldCheck, Delete,
  Mic, SendHorizontal, Paperclip, BarChart3,
  Gift, Star, Check, MessageSquareText, Smartphone, Receipt, Undo2, Volume2,
  Target, Trophy, Bell, PenLine, Hourglass, User,
  FileSignature, Moon as Dormant,
} from "lucide-react";
import { C } from "./theme";

// Toutes les icônes de l'application, au même endroit.
// Trait fin (strokeWidth 1.75) pour un rendu léger et moderne.
const ICONES = {
  micro: Mic, envoyer: SendHorizontal, trombone: Paperclip,
  dashboard: Home, saisie: Plus, stock: Package, credits: BookOpen, plus: MoreHorizontal,
  transferts: ArrowLeftRight, historique: History, fournisseurs: Truck,
  bons_commande: ClipboardList, dettes_fourn: Wallet, promotions: Tag, tranches: Scale, taxes: Receipt, factures_fourn: FileSignature,
  documents: FileText, chat: MessageCircle, equipe: Users, caisse: Lock,
  inventaire: ClipboardCheck, stats: TrendingUp, graphiques: BarChart3, journal: Eye, admin: Crown,
  entrees: PackagePlus, sorties: PackageMinus, profil: Settings,
  // Pictogrammes d'interface
  recherche: Search, sauvegarde: Save, balance: Scale, date: Calendar,
  heure: Clock, argent: Coins, nuage: Cloud, alerte: AlertTriangle, fermer: X,
  // Actions courantes des listes
  supprimer: Trash2, modifier: Pencil, pub: Megaphone, photo: Camera,
  imprimer: Printer, appeler: Phone, panier: ShoppingCart, whatsapp: MessageSquare,
  // Écran Réglages
  boutique: Store, email: Mail, cle: KeyRound, oeil: Eye, oeil_ferme: EyeOff,
  restaurer: RotateCcw, aide: HelpCircle, theme: Palette, nuit: Moon, jour: Sun,
  langue: Globe, devise: Banknote, deconnexion: LogOut, fleche: ChevronRight,
  danger: ShieldAlert,
  // Verrou par code
  verrou: ShieldCheck, retour: Delete,
  /* Ajoutées le 18 déc. 2026 en remplaçant les emojis des boutons. Les
     libellés portaient encore 🎁 ⭐ ✅ 📩 📱 🧾 ↩️ 📝 ➕ à côté d'icônes au
     trait : deux styles dans le même bouton. Ces neuf-là manquaient au
     catalogue, c'est tout ce qui empêchait d'uniformiser.

     Un mot sur deux choix : « devis » prend une feuille signée et « documents »
     une feuille simple, sinon le devis et l'état de compte porteraient la même
     image. Et « dormant » est une lune — c'est déjà l'icône du thème nuit, mais
     ici elle dit un client qui n'achète plus depuis trente jours. */
  cadeau: Gift, etoile: Star, valide: Check, sms: MessageSquareText,
  mobile: Smartphone, recu: Receipt, annulation: Undo2, devis: FileSignature,
  dormant: Dormant, ajouter: Plus, livraison: Truck, ecouter: Volume2,
  cible: Target, trophee: Trophy, cloche: Bell, crayon: PenLine,
  attente: Hourglass, personne: User, rafraichir: RotateCcw,
};

// Icône simple : <Icone nom="stock" taille={20} />
export function Icone({ nom, taille = 20, couleur, trait = 1.75, style }) {
  const Composant = ICONES[nom] || Package;
  return <Composant size={taille} color={couleur || "currentColor"} strokeWidth={trait} style={style} aria-hidden="true" />;
}

// Icône dans une pastille ronde colorée : <Pastille nom="argent" ton="vert" />
export function Pastille({ nom, taille = 18, ton = "vert", diametre = 34 }) {
  const tons = {
    vert: { fond: C.vertClair || "#E6F4EC", icone: C.green },
    rouge: { fond: C.red + "1A", icone: C.red },
    orange: { fond: C.yellow + "1A", icone: C.yellow },
    neutre: { fond: C.surface2, icone: C.muted },
  };
  const t = tons[ton] || tons.vert;
  return (
    <span style={{
      width: diametre, height: diametre, borderRadius: 999, flexShrink: 0,
      background: t.fond, color: t.icone,
      display: "inline-flex", alignItems: "center", justifyContent: "center",
    }}>
      <Icone nom={nom} taille={taille} />
    </span>
  );
}
