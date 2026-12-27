import { useDeferredValue, useMemo, useState } from 'react';
import { PageToolbar } from '../../ui/kit';
import {
  alpha,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  IconButton,
  InputAdornment,
  List,
  ListItemButton,
  ListItemText,
  Stack,
  TextField,
  Typography
} from '@mui/material';
import SearchOutlinedIcon from '@mui/icons-material/SearchOutlined';
import ClearOutlinedIcon from '@mui/icons-material/ClearOutlined';
import SchoolOutlinedIcon from '@mui/icons-material/SchoolOutlined';
import ChevronRightOutlinedIcon from '@mui/icons-material/ChevronRightOutlined';
import MenuBookOutlinedIcon from '@mui/icons-material/MenuBookOutlined';
import { HELP_ARTICLES, type HelpArticle } from './helpArticles';
import { normalizeSearchText } from './helpSearch';
import { fillHeightSx } from '../../ui/fillHeight';

const articleSearchText = (article: HelpArticle): string =>
  normalizeSearchText([
    article.category,
    article.title,
    article.summary,
    ...article.keywords,
    ...article.sections.flatMap((section) => [
      section.heading,
      ...(section.paragraphs ?? []),
      ...(section.bullets ?? [])
    ])
  ].join(' '));

export function HelpTab({ onStartTour }: { onStartTour: () => void }) {
  const [query, setQuery] = useState('');
  const deferredQuery = useDeferredValue(query);
  const [selectedArticleId, setSelectedArticleId] = useState(HELP_ARTICLES[0]?.id ?? '');
  const [category, setCategory] = useState<string>('');
  // Kategorie bez powtórzeń różniących się tylko wielkością liter (np. „Portfel inwestycyjny” / „Portfel Inwestycyjny”).
  const categoryKey = (value: string): string => value.trim().toLocaleLowerCase('pl-PL');
  const categories = useMemo(() => {
    const byKey = new Map<string, string>();
    for (const article of HELP_ARTICLES) if (!byKey.has(categoryKey(article.category))) byKey.set(categoryKey(article.category), article.category);
    return Array.from(byKey.values());
  }, []);

  const filteredArticles = useMemo(() => {
    const terms = normalizeSearchText(deferredQuery).split(/\s+/).filter(Boolean);
    const inCategory = category ? HELP_ARTICLES.filter((article) => categoryKey(article.category) === categoryKey(category)) : HELP_ARTICLES;
    if (terms.length === 0) return inCategory;
    return inCategory.filter((article) => {
      const searchText = articleSearchText(article);
      return terms.every((term) => searchText.includes(term));
    });
  }, [category, deferredQuery]);

  const selectedArticle =
    filteredArticles.find((article) => article.id === selectedArticleId) ??
    filteredArticles[0] ??
    null;

  return (
    <Stack spacing={2.5} sx={fillHeightSx}>
      <PageToolbar title="Pomoc" context="Lokalna baza instrukcji — działa bez internetu" actions={<Button variant="contained" data-tour="start-tour" startIcon={<SchoolOutlinedIcon />} onClick={onStartTour}>Uruchom samouczek</Button>} />
      <Card variant="outlined" sx={{ bgcolor: (t) => alpha(t.palette.primary.main, t.palette.mode === 'dark' ? 0.12 : 0.07), borderColor: (t) => alpha(t.palette.primary.main, 0.25) }}>
        <CardContent sx={{ p: { xs: 2.5, md: 3.5 } }}>
          <Stack direction={{ xs: 'column', md: 'row' }} spacing={2} alignItems={{ md: 'center' }}>
            <Box sx={{ flex: 1, minWidth: 0 }}>
              <Typography variant="h6" sx={{ fontSize: 22 }}>Jak możemy pomóc?</Typography>
              <Typography variant="body2" color="text.secondary">
                Przeszukuj lokalną bazę instrukcji. Wyszukiwarka działa bez połączenia z AI.
              </Typography>
            </Box>
            <TextField
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Szukaj, np. import, dywidendy, backup…"
              aria-label="Szukaj w pomocy"
              sx={{ width: { xs: '100%', md: 480 }, '& .MuiOutlinedInput-root': { bgcolor: 'background.paper', borderRadius: '12px', minHeight: 48 } }}
              InputProps={{
                startAdornment: (
                  <InputAdornment position="start">
                    <SearchOutlinedIcon fontSize="small" />
                  </InputAdornment>
                ),
                endAdornment: query ? (
                  <InputAdornment position="end">
                    <IconButton
                      size="small"
                      onClick={() => setQuery('')}
                      aria-label="Wyczyść wyszukiwanie"
                    >
                      <ClearOutlinedIcon fontSize="small" />
                    </IconButton>
                  </InputAdornment>
                ) : undefined
              }}
            />
          </Stack>
          <Stack direction="row" gap={1} useFlexGap flexWrap="wrap" sx={{ mt: 2 }} role="group" aria-label="Kategorie pomocy">
            {['', ...categories].map((item) => (
              <Chip key={item || 'all'} label={item || 'Wszystkie'} onClick={() => setCategory(item)} color={category === item ? 'primary' : 'default'} variant={category === item ? 'filled' : 'outlined'} aria-pressed={category === item} sx={{ height: 32, ...(category === item ? {} : { bgcolor: 'background.paper' }) }} />
            ))}
          </Stack>
        </CardContent>
      </Card>

      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: { xs: '1fr', md: 'minmax(260px, 0.34fr) minmax(0, 1fr)' },
          gap: 2,
          alignItems: 'start'
        }}
      >
        <Card variant="outlined">
          <CardContent sx={{ p: 0, '&:last-child': { pb: 0 } }}>
            <Box sx={{ px: 2, pt: 2, pb: 1 }}>
              <Stack direction="row" alignItems="center" spacing={1}>
                <MenuBookOutlinedIcon color="primary" fontSize="small" />
                <Typography variant="subtitle1">Artykuły</Typography>
                <Chip
                  size="small"
                  label={filteredArticles.length}
                  sx={{ ml: 'auto !important' }}
                />
              </Stack>
            </Box>

            {filteredArticles.length > 0 ? (
              <List disablePadding sx={{ maxHeight: { md: 'calc(100vh - 315px)' }, overflowY: 'auto' }}>
                {filteredArticles.map((article) => (
                  <ListItemButton
                    key={article.id}
                    selected={selectedArticle?.id === article.id}
                    onClick={() => setSelectedArticleId(article.id)}
                    sx={{
                      px: 2,
                      py: 1.25,
                      borderTop: 1,
                      borderColor: 'divider',
                      alignItems: 'center'
                    }}
                  >
                    <ListItemText
                      primary={article.title}
                      secondary={article.category}
                      primaryTypographyProps={{ variant: 'body2', fontWeight: 500 }}
                      secondaryTypographyProps={{ variant: 'caption' }}
                    />
                    <ChevronRightOutlinedIcon fontSize="small" color="action" />
                  </ListItemButton>
                ))}
              </List>
            ) : (
              <Box sx={{ px: 2, py: 4, textAlign: 'center', borderTop: 1, borderColor: 'divider' }}>
                <Typography variant="body2" fontWeight={500}>Brak pasujących artykułów</Typography>
                <Typography variant="caption" color="text.secondary">
                  Spróbuj użyć krótszej lub bardziej ogólnej frazy.
                </Typography>
              </Box>
            )}
          </CardContent>
        </Card>

        <Card variant="outlined" sx={{ minWidth: 0 }}>
          <CardContent sx={{ p: { xs: 2, md: 3 } }}>
            {selectedArticle ? (
              <Box component="article">
                <Chip size="small" variant="outlined" color="primary" label={selectedArticle.category} />
                <Typography variant="h5" sx={{ mt: 1.25, mb: 0.75 }}>
                  {selectedArticle.title}
                </Typography>
                <Typography variant="body2" color="text.secondary" sx={{ mb: 3 }}>
                  {selectedArticle.summary}
                </Typography>

                <Stack spacing={3}>
                  {selectedArticle.sections.map((section) => (
                    <Box component="section" key={section.heading}>
                      <Typography variant="subtitle1" sx={{ mb: 1 }}>
                        {section.heading}
                      </Typography>
                      {section.paragraphs?.map((paragraph) => (
                        <Typography key={paragraph} variant="body2" sx={{ mb: 1.25, lineHeight: 1.7 }}>
                          {paragraph}
                        </Typography>
                      ))}
                      {section.bullets && (
                        <Box component="ul" sx={{ pl: 2.5, my: 0 }}>
                          {section.bullets.map((bullet) => (
                            <Typography
                              component="li"
                              variant="body2"
                              key={bullet}
                              sx={{ mb: 0.85, pl: 0.5, lineHeight: 1.65 }}
                            >
                              {bullet}
                            </Typography>
                          ))}
                        </Box>
                      )}
                    </Box>
                  ))}
                </Stack>
              </Box>
            ) : (
              <Box sx={{ py: 8, textAlign: 'center' }}>
                <SearchOutlinedIcon color="disabled" sx={{ fontSize: 42 }} />
                <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
                  Zmień wyszukiwaną frazę, aby wyświetlić artykuł.
                </Typography>
              </Box>
            )}
          </CardContent>
        </Card>
      </Box>
    </Stack>
  );
}
