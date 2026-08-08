import AsyncStorage from '@react-native-async-storage/async-storage';
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { supabase } from '../../supabase';

const generarCodigo = () => {
  const caracteres = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let codigo = '';
  for (let i = 0; i < 6; i++) {
    codigo += caracteres.charAt(Math.floor(Math.random() * caracteres.length));
  }
  return codigo;
};

export default function BienvenidaScreen() {
  const router = useRouter();
  const [modo, setModo] = useState<'inicio' | 'crear' | 'unirse'>('inicio');
  const [nombreReto, setNombreReto] = useState('');
  const [codigoIngresado, setCodigoIngresado] = useState('');
  const [cargando, setCargando] = useState(false);
  
  // NUEVO: Estado para mostrar una rueda de carga mientras revisamos el disco duro
  const [verificandoSesion, setVerificandoSesion] = useState(true);

  // NUEVO: Este vigilante se ejecuta nada más abrir la app
  useEffect(() => {
    const comprobarSesion = async () => {
      const idGuardado = await AsyncStorage.getItem('reto_grupo_id');
      if (idGuardado) {
        // Si ya hay un código guardado, te mandamos directo al marcador
        router.replace('/dashboard'); 
      } else {
        // Si no hay nada, apagamos la rueda de carga y mostramos los botones
        setVerificandoSesion(false);
      }
    };
    comprobarSesion();
  }, []);

  const entrarAlReto = async (grupoId: string, codigo: string) => {
    await AsyncStorage.setItem('reto_grupo_id', grupoId);
    await AsyncStorage.setItem('reto_codigo', codigo);
    // Cambiado: Ahora al entrar por primera vez vamos al perfil a rellenar datos, 
    // pero las siguientes veces el useEffect te mandará al dashboard
    router.replace('/perfil');
  };

  const crearReto = async () => {
    if (!nombreReto.trim()) {
      Alert.alert('Falta el nombre', 'Ponle un nombre a vuestro reto.');
      return;
    }
    setCargando(true);

    let intentos = 0;
    while (intentos < 5) {
      const codigo = generarCodigo();
      const { data, error } = await supabase
        .from('grupos')
        .insert([{ nombre: nombreReto.trim(), codigo }])
        .select()
        .single();

      if (!error && data) {
        setCargando(false);
        Alert.alert('¡Reto creado! 🎉', `Compartid este código para que se unan: ${codigo}`);
        await entrarAlReto(data.id, codigo);
        return;
      }

      if (error && error.code !== '23505') {
        setCargando(false);
        Alert.alert('Error', error.message);
        return;
      }
      intentos++;
    }
    setCargando(false);
    Alert.alert('Error', 'No se pudo generar un código único, inténtalo de nuevo.');
  };

  const unirseAReto = async () => {
    if (!codigoIngresado.trim()) {
      Alert.alert('Falta el código', 'Introduce el código que te han pasado.');
      return;
    }
    setCargando(true);

    const { data, error } = await supabase
      .from('grupos')
      .select('id, codigo')
      .eq('codigo', codigoIngresado.trim().toUpperCase())
      .maybeSingle();

    setCargando(false);

    if (error || !data) {
      Alert.alert('Código no válido', 'Revisa que esté bien escrito.');
      return;
    }

    await entrarAlReto(data.id, data.codigo);
  };

  // NUEVO: Pantalla de carga mientras comprueba la sesión
  if (verificandoSesion) {
    return (
      <View style={[styles.container, { justifyContent: 'center', alignItems: 'center' }]}>
        <ActivityIndicator size="large" color="#FF5252" />
        <Text style={{ marginTop: 10, color: '#666' }}>Cargando tu reto...</Text>
      </View>
    );
  }

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={styles.container}>
      <ScrollView contentContainerStyle={styles.scrollContainer}>
        <Text style={styles.title}>Reto Calorías 🔥</Text>

        {modo === 'inicio' && (
          <View>
            <TouchableOpacity style={styles.button} onPress={() => setModo('crear')}>
              <Text style={styles.buttonText}>Crear un reto nuevo</Text>
            </TouchableOpacity>
            <TouchableOpacity style={[styles.button, { backgroundColor: '#333', marginTop: 15 }]} onPress={() => setModo('unirse')}>
              <Text style={styles.buttonText}>Unirme con un código</Text>
            </TouchableOpacity>
          </View>
        )}

        {modo === 'crear' && (
          <View>
            <Text style={styles.label}>Nombre del reto</Text>
            <TextInput style={styles.input} placeholder="Ej: Reto Verano" value={nombreReto} onChangeText={setNombreReto} />
            <TouchableOpacity style={styles.button} onPress={crearReto} disabled={cargando}>
              <Text style={styles.buttonText}>{cargando ? 'Creando...' : 'Crear reto'}</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.linkBtn} onPress={() => setModo('inicio')}>
              <Text style={styles.linkText}>Volver</Text>
            </TouchableOpacity>
          </View>
        )}

        {modo === 'unirse' && (
          <View>
            <Text style={styles.label}>Código de invitación</Text>
            <TextInput
              style={styles.input}
              placeholder="Ej: 7F3K9Q"
              autoCapitalize="characters"
              value={codigoIngresado}
              onChangeText={setCodigoIngresado}
            />
            <TouchableOpacity style={styles.button} onPress={unirseAReto} disabled={cargando}>
              <Text style={styles.buttonText}>{cargando ? 'Comprobando...' : 'Unirme'}</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.linkBtn} onPress={() => setModo('inicio')}>
              <Text style={styles.linkText}>Volver</Text>
            </TouchableOpacity>
          </View>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F9F9F9' },
  scrollContainer: { flexGrow: 1, justifyContent: 'center', paddingHorizontal: 30, paddingVertical: 40 },
  title: { fontSize: 32, fontWeight: 'bold', color: '#333', textAlign: 'center', marginBottom: 40 },
  label: { fontSize: 16, fontWeight: '600', color: '#444', marginBottom: 8, marginTop: 10 },
  input: { backgroundColor: 'white', paddingHorizontal: 15, paddingVertical: 12, borderRadius: 12, fontSize: 16, borderWidth: 1, borderColor: '#E0E0E0' },
  button: { backgroundColor: '#FF5252', paddingVertical: 16, borderRadius: 30, marginTop: 20, alignItems: 'center' },
  buttonText: { color: 'white', fontSize: 18, fontWeight: 'bold' },
  linkBtn: { marginTop: 15, alignItems: 'center' },
  linkText: { color: '#888', fontSize: 15 }
});