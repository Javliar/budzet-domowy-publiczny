// Jedno źródło opisów ulgi na dzieci. Teksty mają mówić dokładnie to, co liczy pitEngine.childRelief:
// gdy zmienia się silnik, zmienia się ten plik, a ekrany, ostrzeżenia i Pomoc dostają tę samą treść.

export const CHILD_RELIEF_COUNTED = 'Ulgę na dzieci liczymy z liczby dzieci i odejmujemy od podatku. Niewykorzystana część wraca do wysokości zapłaconych składek ZUS i zdrowotnej (zdrowotną szacujemy jako 9%).';
export const CHILD_RELIEF_ASSUMED = 'Zakładamy pełną ulgę za 12 miesięcy na każde dziecko. Nie sprawdzamy wieku, nauki, niepełnosprawności i dochodów dzieci, miesięcy opieki ani podziału ulgi między rodziców.';
export const CHILD_RELIEF_ONE_CHILD = 'Przy jednym dziecku stosujemy limit dochodu: 112 000 zł łącznie dla małżonków przez cały rok, w innych przypadkach 56 000 zł na osobę. Nie rozpoznajemy samotnego rodzica i dziecka z niepełnosprawnością (dla nich limit jest wyższy albo go nie ma) i nie wliczamy do limitu dochodów z PIT-38.';
export const CHILD_RELIEF_NOT_COUNTED = 'Nie liczymy rozliczenia samotnego rodzica ani dochodów dzieci.';

/** Pełny opis do miejsc, w których jest miejsce na szczegóły (Pomoc, zakres kalkulatora, okno osoby). */
export const CHILD_RELIEF_DETAILS = [CHILD_RELIEF_COUNTED, CHILD_RELIEF_ASSUMED, CHILD_RELIEF_ONE_CHILD, CHILD_RELIEF_NOT_COUNTED] as const;
