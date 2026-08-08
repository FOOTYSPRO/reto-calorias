import AsyncStorage from '@react-native-async-storage/async-storage';
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, KeyboardAvoidingView, Platform, ScrollView, Share, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { supabase } from '../supabase';

export default function PerfilScreen() {
  const router = useRouter();
  const [grupoId, setGrupoId] = useState<string | null>(null);
  const [codigoReto, setCodigoReto] = useState<string | null>(null);
  // NUEVO: El móvil recordará tu ID personal para saber quién eres en este grupo
  const [miUsuarioId, setMiUsuarioId] = useState<string | null>(null);

  const [cargando, setCargando] = useState(true);
  const [guardando, setGuardando] = useState(false);
  const [guardandoPeso, setGuardandoPeso] = useState(false);

  // Datos completos para el cálculo basal
  const [nombre, setNombre] = useState('');
  const [peso, setPeso] = useState('');
  const [altura, setAltura] = useState('');
  const [edad, setEdad] = useState('');
  const [genero, setGenero] = useState('');
  
  // NUEVO: Cajetín rápido para el peso diario
  const [nuevoPeso, setNuevoPeso] = useState('');

  useEffect(() => {
    cargarDatosLocales();
  }, []);

  const cargarDatosLocales = async () => {
    const gId = await AsyncStorage.getItem('reto_grupo_id');
    const codigo = await AsyncStorage.getItem('reto_codigo');
    const uId = await AsyncStorage.getItem('mi_usuario_id'); // Leemos tu ID

    if (!gId) {
      router.replace('/');
      return;
    }

    setGrupoId(gId);
    setCodigoReto(codigo);
    
    // Si ya te habías registrado en este móvil, bajamos tus datos
    if (uId) {
      setMiUsuarioId(uId);
      await cargarPerfilSupabase(uId);
    } else {
      setCargando(false);
    }
  };

  const cargarPerfilSupabase = async (id: string) => {
    const { data, error } = await supabase.from('usuarios').select('*').eq('id', id).single();
    if (data) {
      setNombre(data.nombre);
      setPeso(data.peso_kg ? String(data.peso_kg) : '');
      setAltura(data.altura_cm ? String(data.altura_cm) : '');
      setNuevoPeso(data.peso_kg ? String(data.peso_kg) : '');
    }
    setCargando(false);
  };

  const compartirCodigo = () => {
    if (codigoReto) {
      Share.share({ message: `Únete a nuestro reto de calorías con el código: ${codigoReto}` });
    }
  };

  const salirDelReto = async () => {
    await AsyncStorage.removeItem('reto_grupo_id');
    await AsyncStorage.removeItem('reto_codigo');
    await AsyncStorage.removeItem('mi_usuario_id'); // Borramos tu huella
    router.replace('/');
  };

  // NUEVO: Función para guardar SOLO el peso diario en 1 segundo
  const registrarPesoHoy = async () => {
    if (!miUsuarioId || !nuevoPeso) return Alert.alert('Error', 'Introduce un peso válido.');
    
    setGuardandoPeso(true);
    try {
      const pesoFloat = parseFloat(nuevoPeso);
      
      // 1. Añadimos el punto a la gráfica de historial
      await supabase.from('historial_peso').insert([{ 
        usuario_id: miUsuarioId, 
        peso_kg: pesoFloat 
      }]);
      
      // 2. Actualizamos tu peso base en tu perfil
      await supabase.from('usuarios').update({ peso_kg: pesoFloat }).eq('id', miUsuarioId);
      
      setPeso(String(pesoFloat)); 
      Alert.alert('¡Registrado! ⚖️', 'Tu peso de hoy se ha añadido a la gráfica de progreso.');
    } catch (error: any) {
      Alert.alert('Error', error.message);
    } finally {
      setGuardandoPeso(false);
    }
  };

  // Función original para recalcular TODO (si cambias de altura, edad, etc)
  const guardarPerfil = async () => {
    if (!grupoId) return;
    if (!nombre || !peso || !altura || !edad || !genero) {
      Alert.alert('¡Ojo!', 'Tenéis que rellenar todos los datos para el cálculo.');
      return;
    }

    let tmb = (10 * parseFloat(peso)) + (6.25 * parseInt(altura)) - (5 * parseInt(edad));

    if (genero.toUpperCase() === 'H') tmb += 5;
    else if (genero.toUpperCase() === 'M') tmb -= 161;
    else return Alert.alert('Error', 'En género pon una H (Hombre) o una M (Mujer).');

    const proteinaG = (tmb * 0.30) / 4;
    const grasaG = (tmb * 0.30) / 9;
    const carbosG = (tmb * 0.40) / 4;

    setGuardando(true);

    const { data: existente } = await supabase
      .from('usuarios')
      .select('id')
      .ilike('nombre', nombre.trim())
      .eq('grupo_id', grupoId)
      .maybeSingle();

    let usuarioId: string | undefined = existente?.id;
    
    const payload = {
      peso_kg: parseFloat(peso),
      altura_cm: parseInt(altura, 10),
      objetivo_calorias: Math.round(tmb),
      objetivo_proteina_g: Math.round(proteinaG),
      objetivo_grasa_g: Math.round(grasaG),
      objetivo_carbos_g: Math.round(carbosG),
    };

    if (usuarioId) {
      const { error } = await supabase.from('usuarios').update(payload).eq('id', usuarioId);
      if (error) {
        Alert.alert('Error al guardar ❌', error.message);
        setGuardando(false); return;
      }
    } else {
      const { data: nuevo, error } = await supabase
        .from('usuarios')
        .insert([{ grupo_id: grupoId, nombre: nombre.trim(), ...payload }])
        .select()
        .single();
      if (error) {
        Alert.alert('Error al guardar ❌', error.message);
        setGuardando(false); return;
      }
      usuarioId = nuevo.id;
    }

    if (usuarioId) {
      // NUEVO: Sellamos este móvil con tu ID para que te recuerde la próxima vez
      await AsyncStorage.setItem('mi_usuario_id', usuarioId);
      setMiUsuarioId(usuarioId);
      
      await supabase.from('historial_peso').insert([{ usuario_id: usuarioId, peso_kg: parseFloat(peso) }]);
    }

    Alert.alert('¡Guardado! ✅', `Tu límite diario es de ${Math.round(tmb)} kcal.`);
    setGuardando(false);
  };

  if (cargando) {
    return (
      <View style={[styles.container, { justifyContent: 'center' }]}>
        <ActivityIndicator size="large" color="#FF5252" />
      </View>
    );
  }

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={styles.container}>
      <ScrollView contentContainerStyle={styles.scrollContainer}>
        <Text style={styles.title}>Centro de Control ⚙️</Text>

        {/* MENÚ SUPERIOR */}
        <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 20, marginBottom: 25, marginTop: 10 }}>
          <TouchableOpacity onPress={() => router.push('/dashboard')}>
            <Text style={{ color: '#4A90D9', fontWeight: '600', fontSize: 16 }}>📊 Marcador</Text>
          </TouchableOpacity>
          <TouchableOpacity onPress={() => router.push('/progreso')}>
            <Text style={{ color: '#4A90D9', fontWeight: '600', fontSize: 16 }}>📈 Progreso</Text>
          </TouchableOpacity>
        </View>

        {codigoReto && (
          <TouchableOpacity style={styles.codeBox} onPress={compartirCodigo}>
            <Text style={styles.codeText}>Código del grupo: {codigoReto}</Text>
            <Text style={{ textAlign: 'center', color: '#E65100', fontSize: 12, marginTop: 4 }}>(toca para compartir por WhatsApp)</Text>
          </TouchableOpacity>
        )}

        {/* EL NUEVO REGISTRO RÁPIDO DE PESO (Aparece una vez hayas creado el perfil) */}
        {miUsuarioId && (
          <View style={styles.quickWeightBox}>
            <Text style={styles.quickWeightTitle}>⚖️ Mi peso de hoy</Text>
            <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
              <TextInput 
                style={[styles.input, { flex: 1, marginBottom: 0 }]} 
                placeholder="Ej: 75.5" 
                keyboardType="numeric" 
                value={nuevoPeso} 
                onChangeText={setNuevoPeso} 
              />
              <TouchableOpacity style={styles.quickWeightBtn} onPress={registrarPesoHoy} disabled={guardandoPeso}>
                {guardandoPeso ? <ActivityIndicator color="white" size="small" /> : <Text style={styles.quickWeightBtnText}>Añadir a gráfica</Text>}
              </TouchableOpacity>
            </View>
          </View>
        )}

        <View style={styles.divider} />
        <Text style={styles.subtitle}>{miUsuarioId ? 'Recalcular calorías base' : 'Crear mi perfil'}</Text>

        <Text style={styles.label}>¿Quién eres?</Text>
        <TextInput style={styles.input} placeholder="Ej: Jorge" value={nombre} onChangeText={setNombre} />

        <Text style={styles.label}>Peso (kg)</Text>
        <TextInput style={styles.input} placeholder="Ej: 75.5" keyboardType="numeric" value={peso} onChangeText={setPeso} />

        <Text style={styles.label}>Altura (cm)</Text>
        <TextInput style={styles.input} placeholder="Ej: 180" keyboardType="numeric" value={altura} onChangeText={setAltura} />

        <Text style={styles.label}>Edad</Text>
        <TextInput style={styles.input} placeholder="Ej: 22" keyboardType="numeric" value={edad} onChangeText={setEdad} />

        <Text style={styles.label}>Género (H o M)</Text>
        <TextInput style={styles.input} placeholder="H o M" maxLength={1} value={genero} onChangeText={setGenero} />

        <TouchableOpacity style={styles.button} onPress={guardarPerfil} disabled={guardando}>
          <Text style={styles.buttonText}>{guardando ? 'Calculando...' : 'Calcular y Guardar Perfil'}</Text>
        </TouchableOpacity>

        <TouchableOpacity style={styles.linkBtn} onPress={salirDelReto}>
          <Text style={styles.linkText}>Salir de este grupo</Text>
        </TouchableOpacity>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F9F9F9' },
  scrollContainer: { flexGrow: 1, justifyContent: 'center', paddingHorizontal: 30, paddingVertical: 40 },
  title: { fontSize: 32, fontWeight: 'bold', color: '#333', textAlign: 'center' },
  subtitle: { fontSize: 16, color: '#666', textAlign: 'center', marginTop: 10, marginBottom: 20 },
  
  codeBox: { backgroundColor: '#FFF3E0', padding: 12, borderRadius: 10, marginBottom: 20 },
  codeText: { textAlign: 'center', color: '#E65100', fontWeight: '600', fontSize: 15 },
  
  quickWeightBox: { backgroundColor: 'white', padding: 20, borderRadius: 15, elevation: 2, marginBottom: 20, borderWidth: 1, borderColor: '#E0E0E0' },
  quickWeightTitle: { fontSize: 16, fontWeight: 'bold', color: '#333', marginBottom: 10 },
  quickWeightBtn: { backgroundColor: '#333', paddingHorizontal: 15, paddingVertical: 12, borderRadius: 10, justifyContent: 'center' },
  quickWeightBtnText: { color: 'white', fontWeight: 'bold' },
  
  divider: { height: 1, backgroundColor: '#E0E0E0', marginVertical: 10 },
  
  label: { fontSize: 16, fontWeight: '600', color: '#444', marginBottom: 8, marginTop: 10 },
  input: { backgroundColor: 'white', paddingHorizontal: 15, paddingVertical: 12, borderRadius: 12, fontSize: 16, borderWidth: 1, borderColor: '#E0E0E0', marginBottom: 5 },
  
  button: { backgroundColor: '#FF5252', paddingVertical: 16, borderRadius: 30, marginTop: 30, alignItems: 'center' },
  buttonText: { color: 'white', fontSize: 18, fontWeight: 'bold' },
  linkBtn: { marginTop: 25, alignItems: 'center' },
  linkText: { color: '#B71C1C', fontSize: 14, fontWeight: '600' }
});